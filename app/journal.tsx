// ============================================================================
// app/journal.tsx — private journal with adaptive prompt + crisis care.
// ----------------------------------------------------------------------------
// PRIVATE: journal entries are owner-only at the DB level; no guardian ever
// sees them. Today's prompt is fetched from /api/journal-prompt, which adapts
// to yesterday's entry when AI is configured (and falls back to a gentle prompt
// library otherwise). If the local crisis scan flags acute distress, we surface
// a calm, dismissible card of helplines — we never block writing.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { FlatList, View, StyleSheet, Linking, Pressable, ActivityIndicator, Animated } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Button, Input, BackButton, Mini, usePressScale } from '../lib/ui';
import { Icon } from '../lib/icons';
import { useFeedback } from '../lib/useFeedback';
import { useConfirm } from '../lib/useConfirm';
import { saveJournal, listJournal, XP } from '../lib/actions';
import { enqueueJournal } from '../lib/offlineQueue';
import { isOffline } from '../lib/offlineStatus';
import { apiGet } from '../lib/api';
import { detectCrisis, helplinesForRegion, GLOBAL_HELPLINE_DIRECTORY, Helpline } from '../lib/crisis';
import { REGION_KEY, DEFAULT_REGION } from '../lib/trackers';
import { useLocalState } from '../lib/localStore';
import { ensureAiConsent } from '../lib/aiConsent';
import { isDecoyMode } from '../lib/decoyMode';
import { ScreenEnter } from '../lib/ScreenEnter';

interface Entry { id: string; body: string; created_at: string; burnAt: string | null; }

function hoursLeft(burnAt: string): number {
  return Math.max(0, Math.ceil((new Date(burnAt).getTime() - Date.now()) / (60 * 60 * 1000)));
}

export default function Journal() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { confirm, Confirm } = useConfirm();

  const [prompt, setPrompt] = useState('What is on your mind today?');
  const [body, setBody] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [showCrisis, setShowCrisis] = useState(false);
  const [burnEntry, setBurnEntry] = useState(false);
  const [busy, setBusy] = useState(false);
  const directoryScale = usePressScale();
  const burnEntryScale = usePressScale();
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [entriesError, setEntriesError] = useState(false);
  const [{ region }] = useLocalState(REGION_KEY, DEFAULT_REGION);
  const helplines = helplinesForRegion(region);

  const load = useCallback(async () => {
    // Decoy PIN / Vault (lib/decoyMode.ts): if the last unlock used the
    // decoy PIN, never fetch or show real past entries — always render as a
    // brand-new, empty journal instead. This is one of the small number of
    // screens that actually enforces decoy mode; see that file's own header
    // comment for what is and isn't covered.
    if (isDecoyMode()) {
      setEntries([]);
      setEntriesError(false);
      setLoadingEntries(false);
      return;
    }
    // H1/0055: yesterday's entry only gets sent to the AI model for an
    // adaptive prompt once consent is recorded server-side — declining still gets a
    // real prompt, just from the non-AI library instead. The route checks
    // its own record of the choice this triggers (lib/aiConsent.ts), so
    // there's nothing to pass along here beyond just asking.
    await ensureAiConsent(confirm);
    const [p, list] = await Promise.all([
      apiGet<{ prompt: string }>('/api/journal-prompt'),
      listJournal(),
    ]);
    if (p?.prompt) setPrompt(p.prompt);
    setEntriesError(!list.ok);
    if (list.ok) setEntries(list.data);
    setLoadingEntries(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function onChange(t: string) {
    setBody(t);
    if (!showCrisis && detectCrisis(t)) setShowCrisis(true);
  }

  async function submit() {
    if (!body.trim()) return show('Write something first.', 'error');
    // Decoy mode: never actually write to the real journal — a coercer
    // typing into what looks like a normal entry shouldn't create a real,
    // permanent row. Fake the same success feedback so the illusion holds.
    if (isDecoyMode()) {
      setBody('');
      show(`+${XP.journal} XP`, 'success');
      return;
    }
    const crisis = detectCrisis(body);
    setBusy(true);
    const res = await saveJournal(body.trim(), crisis, burnEntry);
    setBusy(false);
    if (!res.ok) {
      // Queued instead of shown as an error when it's specifically a
      // connectivity failure — lib/offlineQueue.ts replays this exact
      // saveJournal call once back online. The entry won't appear in the
      // list below until it actually syncs (listJournal() is a real server
      // read), so this is honest about "saved, not yet synced" rather than
      // pretending it's already in the list.
      if (isOffline()) {
        await enqueueJournal(body.trim(), crisis, burnEntry);
        setBody('');
        setBurnEntry(false);
        show("Saved — will sync once you're back online", 'success');
        return;
      }
      return show(res.error, 'error');
    }
    setBody('');
    setBurnEntry(false);
    const xpText = res.data.xpAwarded ? `+${XP.journal} XP` : 'Saved';
    show(burnEntry ? `${xpText} · this one burns in 24h` : xpText, 'success');
    load();
  }

  const listHeader = (
    <>
      <Confirm />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Journal</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>Private to you. Always.</Text>

      {/* Crisis care card — gentle, dismissible, never blocking */}
      {showCrisis && (
        <Card variant="tint" style={{ borderColor: palette.accent }}>
          <Text style={{ fontWeight: '700', color: palette.text, marginBottom: 8 }}>
            You deserve support right now 💗
          </Text>
          <Text variant="muted" style={{ marginBottom: 12 }}>
            If things feel heavy, reaching out can help. These are free and confidential.
          </Text>
          {helplines.map((h) => (
            <HelplineRow
              key={h.name}
              helpline={h}
              onPress={() => {
                const digits = h.contact.replace(/\D/g, '');
                if (!digits) return;
                // No .catch() here used to mean a tap silently did nothing
                // if the platform couldn't handle tel: (reliably the case on
                // desktop web) — the one place in this app that can least
                // afford a dead tap with zero feedback.
                Linking.openURL(`tel:${digits}`).catch(() =>
                  show(`Could not open the dialer — call ${h.contact} directly.`, 'error'));
              }}
            />
          ))}
          <Pressable
            onPress={() => Linking.openURL(GLOBAL_HELPLINE_DIRECTORY.url).catch(() => show('Could not open that link', 'error'))}
            onPressIn={directoryScale.onPressIn}
            onPressOut={directoryScale.onPressOut}
          >
            <Animated.View style={{ paddingVertical: 8, transform: [{ scale: directoryScale.scale }] }}>
              <Text style={{ color: palette.accent, textDecorationLine: 'underline', fontSize: 12.5 }}>{GLOBAL_HELPLINE_DIRECTORY.label}</Text>
            </Animated.View>
          </Pressable>
          <Button title="Dismiss" variant="ghost" onPress={() => setShowCrisis(false)} style={{ marginTop: 8 }} />
        </Card>
      )}

      {/* Today's adaptive prompt */}
      <Card>
        <Text variant="label" style={{ marginBottom: 6 }}>Today's prompt</Text>
        <Text style={{ color: palette.text, fontStyle: 'italic', marginBottom: 12 }}>{prompt}</Text>
        <Input
          placeholder="Write freely..."
          value={body}
          onChangeText={onChange}
          multiline
          maxLength={5000}
          style={{ height: 140, textAlignVertical: 'top' }}
        />
        <Pressable
          onPress={() => setBurnEntry((v) => !v)}
          onPressIn={burnEntryScale.onPressIn}
          onPressOut={burnEntryScale.onPressOut}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: burnEntry }}
        >
          <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, transform: [{ scale: burnEntryScale.scale }] }}>
          <Icon name="flame" size={16} color={burnEntry ? palette.accent : palette.textMuted} />
          <Text style={{ color: burnEntry ? palette.text : palette.textMuted, fontSize: 13, flex: 1 }}>
            Auto-delete this entry after 24 hours
          </Text>
          <View style={{
            width: 20, height: 20, borderRadius: 6, borderWidth: 1.5,
            borderColor: burnEntry ? palette.accent : palette.border,
            backgroundColor: burnEntry ? palette.accent : 'transparent',
            alignItems: 'center', justifyContent: 'center',
          }}>
            {burnEntry && <Icon name="check" size={13} color={palette.accentInk} />}
          </View>
          </Animated.View>
        </Pressable>
        <Button title="Save entry" onPress={submit} loading={busy} style={{ marginTop: 12 }} />
      </Card>
    </>
  );

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute', which needs the actual screen
          as its positioning context — it used to live inside listHeader,
          which scrolls away with the FlatList's content. Rendered as a
          sibling of the FlatList here instead, it stays fixed to the real
          viewport regardless of scroll position. */}
      <Feedback />
      <FlatList
        style={{ backgroundColor: palette.bg }}
        contentContainerStyle={styles.wrap}
        data={entries}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          loadingEntries ? (
            <ActivityIndicator color={palette.accent} style={{ marginTop: 20 }} />
          ) : entriesError ? (
            <View style={{ alignItems: 'center', marginTop: 20 }}>
              <Mini style={{ textAlign: 'center', marginBottom: 10 }}>Couldn't load your past entries.</Mini>
              <Button title="Retry" variant="ghost" size="sm" onPress={load} />
            </View>
          ) : (
            <Mini style={{ textAlign: 'center', marginTop: 20 }}>Your past entries will show up here — write your first one above.</Mini>
          )
        }
        renderItem={({ item: e }) => (
          <Card>
            <Text style={{ color: palette.text, lineHeight: 20 }} numberOfLines={4}>{e.body}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
              <Text variant="muted" style={{ fontSize: 11 }}>
                {new Date(e.created_at).toLocaleDateString()}
              </Text>
              {e.burnAt && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Icon name="flame" size={12} color={palette.accent} />
                  <Mini style={{ color: palette.accent }}>Burns in {hoursLeft(e.burnAt)}h</Mini>
                </View>
              )}
            </View>
          </Card>
        )}
      />
    </ScreenEnter>
  );
}

// HelplineRow — extracted out of the helplines.map() above so each row gets
// its own usePressScale() instance (a single shared scale value would
// animate every helpline row together on any one tap).
function HelplineRow({ helpline, onPress }: { helpline: Helpline; onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut}>
      <Animated.View style={{ paddingVertical: 8, transform: [{ scale }] }}>
        <Text style={{ color: palette.text, fontWeight: '600' }}>{helpline.name}</Text>
        <Text style={{ color: palette.accent }}>{helpline.contact}</Text>
        <Text variant="muted" style={{ fontSize: 11 }}>{helpline.note}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
