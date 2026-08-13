// ============================================================================
// app/letter.tsx — "Letter to future me" (30-day seal).
// ----------------------------------------------------------------------------
// Write a letter that's sealed for 30 days. The seal is enforced in the
// database (future_letters has no SELECT policy — see migration 0012 and
// my_letters()), so body is genuinely never sent to the client until
// unlock_at. Locked letters show a countdown PLUS a blurred placeholder — but
// since the real text never arrives while locked, that placeholder is fixed
// decoy copy behind a frosted veil, not the real letter with a CSS blur on
// top (which would mean shipping the real text early and just hiding it,
// defeating the whole point of the server-side seal).
// ============================================================================

import React, { useCallback, useState } from 'react';
import { ScrollView, View, Pressable, StyleSheet, Animated } from 'react-native';
import { Image } from 'expo-image';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Crypto from 'expo-crypto';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Button, Input, BackButton, usePressScale } from '../lib/ui';
import { Icon } from '../lib/icons';
import { useFeedback } from '../lib/useFeedback';
import { useConfirm } from '../lib/useConfirm';
import { apiGet, apiPost } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useProfile } from '../lib/useProfile';
import { sealLetterXp } from '../lib/actions';
import { ScreenEnter } from '../lib/ScreenEnter';

const SEALED_PLACEHOLDER =
  'Dear future me, by the time you read this, some things will have changed ' +
  'and others will still feel the same. I hope you remember why today ' +
  'mattered, and what you were working toward when you wrote these words ' +
  'down for someone you have not met yet.';

const PHOTO_LIMIT = 5;

interface Letter {
  id: string;
  created_at: string;
  unlock_at: string;
  unlocked: boolean;
  body: string | null;
  photo_paths: string[];
}

function daysLeft(unlockAt: string): number {
  const ms = new Date(unlockAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / (24 * 3600 * 1000)));
}

// H-03 (security audit): this used to build its own RFC4122 v4 string with
// Math.random(), which isn't cryptographically secure — since the id is
// used as a storage path segment (letter-photos/{user}/{letterId}/...)
// before the row exists, a predictable id is a weaker defense-in-depth
// layer than expo-crypto's real CSPRNG-backed randomUUID(), even though
// RLS independently checks ownership at read time either way.

export default function LetterScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { confirm, Confirm } = useConfirm();
  const { profile } = useProfile();
  const [body, setBody] = useState('');
  const [letters, setLetters] = useState<Letter[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<string[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await apiGet<{ letters: Letter[] }>('/api/letters');
    if (!res?.letters) return;
    setLetters(res.letters);

    // Signed URLs only resolve for photos whose letter is unlocked — storage
    // RLS (migration 0013) checks that against future_letters itself, so this
    // just quietly returns nothing for anything still sealed.
    const entries = await Promise.all(
      res.letters
        .filter((l) => l.unlocked && l.photo_paths.length > 0)
        .map(async (l): Promise<[string, string[]]> => {
          const { data } = await supabase.storage.from('letter-photos').createSignedUrls(l.photo_paths, 3600);
          return [l.id, (data ?? []).map((d) => d.signedUrl).filter((u): u is string => !!u)];
        }),
    );
    setPhotoUrls(Object.fromEntries(entries));
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function addPhoto() {
    if (pendingPhotos.length >= PHOTO_LIMIT) return show(`Up to ${PHOTO_LIMIT} photos per letter`, 'error');
    confirm('Add a photo', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Take photo', onPress: () => pickPhoto('camera') },
      { text: 'Choose from library', onPress: () => pickPhoto('library') },
    ]);
  }
  async function pickPhoto(source: 'camera' | 'library') {
    try {
      const perm = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return show('Permission needed to add a photo.', 'error');
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ quality: 0.5 })
        : await ImagePicker.launchImageLibraryAsync({ quality: 0.5 });
      if (result.canceled) return;
      // M18: matches the letter-photos bucket's own 5MB file_size_limit
      // (migration 0048) — checking here means a clear message before an
      // upload attempt, instead of a confusing failure after the fact.
      const fileSize = result.assets[0].fileSize;
      if (fileSize && fileSize > 5 * 1024 * 1024) {
        return show('That photo is too large (max 5MB) — try a lower quality one.', 'error');
      }
      setPendingPhotos((prev) => [...prev, result.assets[0].uri]);
    } catch {
      show('Could not add that photo', 'error');
    }
  }
  function removePendingPhoto(uri: string) {
    setPendingPhotos((prev) => prev.filter((p) => p !== uri));
  }

  // Uploads straight into the private letter-photos bucket at
  // {user_id}/{letter_id}/... — storage RLS (migration 0013) is what actually
  // keeps this unreadable before unlock_at, not anything client-side.
  async function uploadPhoto(uri: string, userId: string, letterId: string, index: number): Promise<string | null> {
    try {
      const fetched = await fetch(uri);
      const buffer = await fetched.arrayBuffer();
      const path = `${userId}/${letterId}/${index}-${Date.now()}.jpg`;
      const { error } = await supabase.storage.from('letter-photos').upload(path, buffer, { contentType: 'image/jpeg' });
      return error ? null : path;
    } catch {
      return null;
    }
  }

  async function submit() {
    if (!body.trim()) return show('Write your letter first.', 'error');
    if (!profile) return show('Still loading your profile — try again in a moment.', 'error');
    setBusy(true);
    const letterId = Crypto.randomUUID();
    const photoPaths: string[] = [];
    for (let i = 0; i < pendingPhotos.length; i++) {
      const path = await uploadPhoto(pendingPhotos[i], profile.id, letterId, i);
      if (path) photoPaths.push(path);
    }
    const photosFailed = photoPaths.length < pendingPhotos.length;
    // Letter content is created by the API route; XP is a separate checked
    // call (was a bare, unchecked RPC — a failure here used to still show
    // "+25 XP" to the user with nothing actually granted).
    const res = await apiPost('/api/letters', { id: letterId, body: body.trim(), photoPaths });
    let xpRes: { ok: boolean; error?: string; data?: { xpAwarded: boolean } } = { ok: true, data: { xpAwarded: false } };
    if (res?.ok) xpRes = await sealLetterXp();
    setBusy(false);
    if (!res?.ok) return show(res?.error ?? 'Could not seal letter.', 'error');
    setBody('');
    setPendingPhotos([]);
    if (!xpRes.ok) {
      show('Sealed for 30 days, but XP could not be awarded', 'error');
    } else if (photosFailed) {
      show('Sealed, but some photos failed to attach', 'error');
    } else if (xpRes.data?.xpAwarded) {
      show('Sealed for 30 days · +25 XP', 'success');
    } else {
      show('Sealed for 30 days', 'success');
    }
    load();
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content (a toast fired
          while reading past letters below the fold otherwise renders
          off-screen). Confirm is unaffected — it uses a real <Modal>. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap} keyboardDismissMode="on-drag">
      <Confirm />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Letter to Future Me</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>
        Write to yourself. It stays sealed for 30 days.
      </Text>

      <Card>
        <Input
          placeholder="Dear future me..."
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={5000}
          style={{ height: 140, textAlignVertical: 'top' }}
        />
        {pendingPhotos.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {pendingPhotos.map((uri) => (
              <View key={uri}>
                <Image source={{ uri }} style={styles.thumb} transition={150} />
                <PendingPhotoRemoveButton onPress={() => removePendingPhoto(uri)} />
              </View>
            ))}
          </View>
        )}
        <Button
          title={`+ Add a photo (${pendingPhotos.length}/${PHOTO_LIMIT})`}
          variant="ghost"
          size="sm"
          onPress={addPhoto}
          disabled={pendingPhotos.length >= PHOTO_LIMIT}
          style={{ marginTop: 10 }}
        />
        <Button title="Seal letter" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
      </Card>

      {letters.map((l) => (
        <Card key={l.id}>
          {l.unlocked ? (
            <>
              <Text variant="label" style={{ color: palette.good, marginBottom: 6 }}>Unlocked</Text>
              <Text style={{ color: palette.text, lineHeight: 20 }}>{l.body}</Text>
              {(photoUrls[l.id]?.length ?? 0) > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {photoUrls[l.id].map((url) => (
                    <Image key={url} source={{ uri: url }} style={styles.thumb} transition={150} cachePolicy="disk" />
                  ))}
                </View>
              )}
            </>
          ) : (
            <View style={styles.sealedWrap}>
              <Text
                numberOfLines={5}
                style={{ color: palette.text, lineHeight: 20, opacity: 0.3, letterSpacing: 0.5 }}
              >
                {SEALED_PLACEHOLDER}
              </Text>
              {/* A translucent veil here previously let the decoy text
                  bleed through legibly on top of the "Sealed" label instead
                  of being obscured (confirmed live via Maestro screenshot,
                  across every theme including Midnight, which isn't
                  covered by the isDark boolean this used to branch on).
                  Fully opaque removes any dependence on getting an
                  opacity/hue match right per-theme. */}
              <View
                style={[
                  styles.sealedVeil,
                  { backgroundColor: palette.surface },
                ]}
              >
                <Icon name="lock" size={22} color={palette.accent} strokeWidth={1.8} />
                <Text variant="label" style={{ marginTop: 6 }}>Sealed</Text>
                <Text variant="muted">Opens in {daysLeft(l.unlock_at)} day{daysLeft(l.unlock_at) === 1 ? '' : 's'}.</Text>
              </View>
            </View>
          )}
          <Text variant="muted" style={{ fontSize: 11, marginTop: 8 }}>
            Written {new Date(l.created_at).toLocaleDateString()}
          </Text>
        </Card>
      ))}

      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  sealedWrap: { borderRadius: 10, overflow: 'hidden', position: 'relative' },
  sealedVeil: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center',
  },
  thumb: { width: 64, height: 64, borderRadius: 10 },
  thumbRemove: {
    position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(26,14,20,0.75)', alignItems: 'center', justifyContent: 'center',
  },
});

// PendingPhotoRemoveButton — extracted out of the pendingPhotos.map() above
// so each thumbnail's remove button gets its own usePressScale() instance
// (a single shared scale value would animate every thumbnail's × together).
// Sizing/position (absolute, width/height) stays on the Pressable itself —
// the inner Animated.View only adds the transform, matching Button's own
// split between outer box-sizing and inner visual transform.
function PendingPhotoRemoveButton({ onPress }: { onPress: () => void }) {
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} style={styles.thumbRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove photo">
      <Animated.View style={{ transform: [{ scale }] }}>
        <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700', lineHeight: 14 }}>×</Text>
      </Animated.View>
    </Pressable>
  );
}
