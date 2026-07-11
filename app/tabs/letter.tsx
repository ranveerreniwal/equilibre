// ============================================================================
// app/tabs/letter.tsx — "Letter to future me" (30-day seal).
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
import { ScrollView, View, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, BackButton } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { apiGet, apiPost } from '../../lib/api';
import { supabase } from '../../lib/supabase';

const SEALED_PLACEHOLDER =
  'Dear future me, by the time you read this, some things will have changed ' +
  'and others will still feel the same. I hope you remember why today ' +
  'mattered, and what you were working toward when you wrote these words ' +
  'down for someone you have not met yet.';

interface Letter {
  id: string;
  created_at: string;
  unlock_at: string;
  unlocked: boolean;
  body: string | null;
}

function daysLeft(unlockAt: string): number {
  const ms = new Date(unlockAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / (24 * 3600 * 1000)));
}

export default function LetterScreen() {
  const { palette, isDark } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const [body, setBody] = useState('');
  const [letters, setLetters] = useState<Letter[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await apiGet<{ letters: Letter[] }>('/api/letters');
    if (res?.letters) setLetters(res.letters);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function submit() {
    if (!body.trim()) return show('Write your letter first.', 'error');
    setBusy(true);
    // Award XP client-side via RPC (letter content is created by the API route).
    const res = await apiPost('/api/letters', { body: body.trim() });
    if (res?.ok) {
      await supabase.rpc('award_xp', { p_delta: 25, p_reason: 'letter' });
    }
    setBusy(false);
    if (!res?.ok) return show(res?.error ?? 'Could not seal letter.', 'error');
    setBody('');
    show('Sealed for 30 days · +25 XP', 'success');
    load();
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Letter to Future Me</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>
        Write to yourself. It stays sealed for 30 days.
      </Text>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Input
          placeholder="Dear future me..."
          value={body}
          onChangeText={setBody}
          multiline
          style={{ height: 140, textAlignVertical: 'top' }}
        />
        <Button title="Seal letter" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
      </View>

      {letters.map((l) => (
        <View key={l.id} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          {l.unlocked ? (
            <>
              <Text variant="label" style={{ color: palette.good, marginBottom: 6 }}>Unlocked</Text>
              <Text style={{ color: palette.text, lineHeight: 20 }}>{l.body}</Text>
            </>
          ) : (
            <View style={styles.sealedWrap}>
              <Text
                numberOfLines={5}
                style={{ color: palette.text, lineHeight: 20, opacity: 0.3, letterSpacing: 0.5 }}
              >
                {SEALED_PLACEHOLDER}
              </Text>
              <View
                style={[
                  styles.sealedVeil,
                  { backgroundColor: isDark ? 'rgba(10,14,31,0.78)' : 'rgba(255,246,250,0.82)' },
                ]}
              >
                <Icon name="lock" size={22} color={colors.roseDeep} strokeWidth={1.8} />
                <Text variant="label" style={{ marginTop: 6 }}>Sealed</Text>
                <Text variant="muted">Opens in {daysLeft(l.unlock_at)} day{daysLeft(l.unlock_at) === 1 ? '' : 's'}.</Text>
              </View>
            </View>
          )}
          <Text variant="muted" style={{ fontSize: 11, marginTop: 8 }}>
            Written {new Date(l.created_at).toLocaleDateString()}
          </Text>
        </View>
      ))}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
  sealedWrap: { borderRadius: 10, overflow: 'hidden' },
  sealedVeil: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center',
  },
});
