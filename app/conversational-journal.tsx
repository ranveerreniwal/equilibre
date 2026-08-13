// ============================================================================
// app/conversational-journal.tsx — a real back-and-forth journaling
// conversation (distinct from app/journal.tsx's single daily entry).
// ----------------------------------------------------------------------------
// The conversation lives only in this screen's state — nothing is persisted
// turn-by-turn. "Save to journal" compresses the transcript into one
// lib/actions.ts saveJournal() call, so it becomes a completely normal
// journal entry: same crisis-keyword scan, same Data Auto-Burn option.
// ============================================================================

import React, { useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, Switch } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Button, Input, BackButton, Mini } from '../lib/ui';
import { useFeedback } from '../lib/useFeedback';
import { useLocalState } from '../lib/localStore';
import { TONE_KEY, DEFAULT_TONE } from '../lib/trackers';
import { saveJournal, XP } from '../lib/actions';
import { apiPost } from '../lib/api';
import { ensureAiConsent } from '../lib/aiConsent';
import { detectCrisis, helplinesForRegion } from '../lib/crisis';
import { REGION_KEY, DEFAULT_REGION } from '../lib/trackers';
import { ChatBubble, ChatTypingBubble, ChatSourceNote, ChatMessage } from '../lib/AiChatThread';
import { useConfirm } from '../lib/useConfirm';
import { ScreenEnter } from '../lib/ScreenEnter';

export default function ConversationalJournal() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { confirm, Confirm } = useConfirm();
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);
  const [{ region }] = useLocalState(REGION_KEY, DEFAULT_REGION);
  const helplines = helplinesForRegion(region);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [lastSource, setLastSource] = useState<'ai' | 'template' | null>(null);
  const [saving, setSaving] = useState(false);
  const [showCrisis, setShowCrisis] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  async function send() {
    const text = input.trim();
    if (!text || sending) return;

    if (detectCrisis(text)) setShowCrisis(true);

    const allowed = await ensureAiConsent(confirm);
    const next = [...messages, { role: 'user' as const, content: text }];
    setMessages(next);
    setInput('');
    setSending(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);

    // ensureAiConsent still lets a "not now" through to the route itself —
    // the route re-checks the server-recorded consent value regardless of
    // what this client call resolves to, same as every other AI feature.
    void allowed;
    const res = await apiPost<{ reply: string; source: 'ai' | 'template' }>('/api/conversational-journal', {
      messages: next,
      tone: toneState.tone,
    });
    setSending(false);
    if (!res?.reply) {
      show('Could not send that — try again.', 'error');
      return;
    }
    setLastSource(res.source);
    setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
  }

  async function saveToJournal() {
    if (!messages.length) return;
    setSaving(true);
    const transcript = messages
      .map((m) => (m.role === 'user' ? m.content : `— ${m.content}`))
      .join('\n\n');
    const crisisFlag = messages.some((m) => m.role === 'user' && detectCrisis(m.content));
    const res = await saveJournal(transcript, crisisFlag);
    setSaving(false);
    if (!res.ok) return show(res.error, 'error');
    show(res.data.xpAwarded ? `Saved to your journal — +${XP.journal} XP` : 'Saved to your journal', 'success');
    router.back();
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <Feedback />
      <Confirm />
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <Text style={{ fontFamily: 'serif', fontSize: 22, color: palette.text, marginLeft: 12 }}>
          Conversational Journaling
        </Text>
      </View>

      {showCrisis && (
        <Card variant="tint" style={{ marginHorizontal: 20, marginBottom: 10 }}>
          <Text style={{ fontSize: 13, color: palette.text, lineHeight: 19 }}>
            That sounds heavy. You don't have to carry it alone — {helplines[0]?.name ?? 'support'} is here: {helplines[0]?.contact ?? ''}
          </Text>
          <Button title="Dismiss" variant="ghost" size="sm" onPress={() => setShowCrisis(false)} style={{ marginTop: 8 }} />
        </Card>
      )}

      {/* A ScrollView doesn't hug its content the way a plain View does —
          giving it style={undefined} for the empty case (the previous
          attempt at this fix) still left it claiming the full remaining
          flex space, shoving the composer down to the bottom edge with a
          huge dead gap above it, unlike every other single-input screen
          (Distortion Catcher, Relationship Lab) where the input sits right
          below the intro copy. Rendering a plain, unflexed View for the
          empty case sidesteps that entirely — only swapping to the real
          ScrollView once there's an actual conversation to scroll. */}
      {messages.length === 0 ? (
        <View style={{ padding: 20 }}>
          <Mini style={{ textAlign: 'center', marginTop: 20 }}>
            Write whatever's on your mind — this is a real back-and-forth, not a single prompt.
          </Mini>
        </View>
      ) : (
        <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingBottom: 12 }}>
          {messages.map((m, i) => (
            <ChatBubble key={i} message={m} />
          ))}
          {sending && <ChatTypingBubble />}
        </ScrollView>
      )}

      <ChatSourceNote source={lastSource} />

      <View style={styles.composer}>
        <Input
          value={input}
          onChangeText={setInput}
          placeholder="Write here…"
          multiline
          style={{ maxHeight: 100, flex: 1 }}
        />
        {/* fullWidth=false is load-bearing here: Button defaults to
            fullWidth=true (width:'100%'), which inside this flexDirection:
            'row' composer resolves against the whole row's width, not the
            Send button's own content — it rendered as a full-width bar
            sitting on top of the Input instead of a small pill beside it,
            with the Input squeezed to near zero and hidden underneath. */}
        <Button title="Send" size="sm" fullWidth={false} onPress={send} disabled={!input.trim() || sending} style={{ marginLeft: 8 }} />
      </View>
      {messages.length > 0 && (
        // marginRight clears the persistent crisis-access button (fixed
        // bottom-right, right:18/width:46 — lib/CrisisAccess.tsx) — this
        // button sits flush at the screen's bottom edge with no scroll
        // padding to float the crisis button over instead, unlike most
        // other screens, so a plain marginHorizontal:20 let the crisis
        // button visibly overlap its right edge (confirmed live).
        <Button
          title="Save to journal"
          variant="ghost"
          onPress={saveToJournal}
          loading={saving}
          style={{ marginLeft: 20, marginRight: 76, marginBottom: 20 }}
        />
      )}
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 60, paddingBottom: 14 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 20, paddingBottom: 10 },
});
