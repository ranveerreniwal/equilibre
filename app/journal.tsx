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
import { FlatList, View, StyleSheet, Linking, Pressable } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Button, Input, BackButton, Mini } from '../lib/ui';
import { useFeedback } from '../lib/useFeedback';
import { useConfirm } from '../lib/useConfirm';
import { saveJournal, listJournal, XP } from '../lib/actions';
import { apiGet } from '../lib/api';
import { detectCrisis, HELPLINES } from '../lib/crisis';
import { ensureAiConsent } from '../lib/aiConsent';

interface Entry { id: string; body: string; created_at: string; }

export default function Journal() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { confirm, Confirm } = useConfirm();

  const [prompt, setPrompt] = useState('What is on your mind today?');
  const [body, setBody] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [showCrisis, setShowCrisis] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    // H1: yesterday's entry only gets sent to Anthropic for an adaptive
    // prompt with explicit consent — declining still gets a real prompt,
    // just from the non-AI library instead.
    const aiConsent = await ensureAiConsent(confirm);
    const [p, list] = await Promise.all([
      apiGet<{ prompt: string }>(`/api/journal-prompt?aiConsent=${aiConsent}`),
      listJournal(),
    ]);
    if (p?.prompt) setPrompt(p.prompt);
    if (list.ok) setEntries(list.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function onChange(t: string) {
    setBody(t);
    if (!showCrisis && detectCrisis(t)) setShowCrisis(true);
  }

  async function submit() {
    if (!body.trim()) return show('Write something first.', 'error');
    const crisis = detectCrisis(body);
    setBusy(true);
    const res = await saveJournal(body.trim(), crisis);
    setBusy(false);
    if (!res.ok) return show(res.error, 'error');
    setBody('');
    show(`+${XP.journal} XP`, 'success');
    load();
  }

  const listHeader = (
    <>
      <Feedback />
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
          {HELPLINES.map((h) => (
            <Pressable
              key={h.name}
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
              style={{ paddingVertical: 8 }}
            >
              <Text style={{ color: palette.text, fontWeight: '600' }}>{h.name}</Text>
              <Text style={{ color: palette.accent }}>{h.contact}</Text>
              <Text variant="muted" style={{ fontSize: 11 }}>{h.note}</Text>
            </Pressable>
          ))}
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
        <Button title="Save entry" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
      </Card>
    </>
  );

  return (
    <FlatList
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.wrap}
      data={entries}
      keyExtractor={(e) => e.id}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={
        <Mini style={{ textAlign: 'center', marginTop: 20 }}>Your past entries will show up here — write your first one above.</Mini>
      }
      renderItem={({ item: e }) => (
        <Card>
          <Text style={{ color: palette.text, lineHeight: 20 }} numberOfLines={4}>{e.body}</Text>
          <Text variant="muted" style={{ fontSize: 11, marginTop: 6 }}>
            {new Date(e.created_at).toLocaleDateString()}
          </Text>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
