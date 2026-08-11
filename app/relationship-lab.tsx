// ============================================================================
// app/relationship-lab.tsx — practice a hard conversation before having it
// for real, by roleplaying against an AI playing "the other person."
// ----------------------------------------------------------------------------
// Two steps: describe the real situation, then a roleplay chat thread
// (backend/routes/relationship-lab.ts stays in character). "Get feedback"
// switches the same route to its out-of-character feedback mode instead of
// continuing the scene. Nothing here is persisted — this is a practice
// space, not a record.
// ============================================================================

import React, { useRef, useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Button, Input, BackButton, Mini } from '../lib/ui';
import { Icon } from '../lib/icons';
import { colors, typography } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { useConfirm } from '../lib/useConfirm';
import { useLocalState } from '../lib/localStore';
import { TONE_KEY, DEFAULT_TONE } from '../lib/trackers';
import { apiPost } from '../lib/api';
import { ensureAiConsent } from '../lib/aiConsent';
import { ChatBubble, ChatTypingBubble, ChatSourceNote, ChatMessage } from '../lib/AiChatThread';
import { ScreenEnter } from '../lib/ScreenEnter';

export default function RelationshipLab() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { confirm, Confirm } = useConfirm();
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);

  const [scenario, setScenario] = useState('');
  const [started, setStarted] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [lastSource, setLastSource] = useState<'ai' | 'template' | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  async function beginScene() {
    if (!scenario.trim()) return;
    await ensureAiConsent(confirm);
    setStarted(true);
  }

  async function sendTurn() {
    const text = input.trim();
    if (!text || sending) return;
    const next = [...messages, { role: 'user' as const, content: text }];
    setMessages(next);
    setInput('');
    setSending(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);

    const res = await apiPost<{ reply: string; source: 'ai' | 'template' }>('/api/relationship-lab', {
      scenario: scenario.trim(),
      messages: next,
      mode: 'roleplay',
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

  async function getFeedback() {
    if (sending) return;
    setSending(true);
    const res = await apiPost<{ reply: string; source: 'ai' | 'template' }>('/api/relationship-lab', {
      scenario: scenario.trim(),
      messages,
      mode: 'feedback',
      tone: toneState.tone,
    });
    setSending(false);
    if (!res?.reply) {
      show('Could not get feedback — try again.', 'error');
      return;
    }
    setLastSource(res.source);
    // Feedback is a distinct, out-of-character moment — appended as its own
    // bubble rather than folded into the scene, so it's visually clear
    // when the roleplay stopped and real advice started.
    setMessages((prev) => [...prev, { role: 'assistant', content: `💬 Feedback: ${res.reply}` }]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
  }

  function startOver() {
    setScenario('');
    setStarted(false);
    setMessages([]);
  }

  if (!started) {
    return (
      <ScreenEnter style={{ backgroundColor: palette.bg }}>
        <Feedback />
        <Confirm />
        <ScrollView contentContainerStyle={styles.wrap}>
          <View style={styles.header}>
            <BackButton onPress={() => router.back()} />
            <View style={[styles.catLogo, { backgroundColor: colors.rose }]}>
              <Icon name="community" size={19} color="#fff" />
            </View>
            <Text style={{ fontFamily: typography.serifMedium, fontSize: 22, color: palette.text }}>
              Relationship Lab
            </Text>
          </View>
          <Mini style={{ marginBottom: 16 }}>
            Describe a real conversation you're dreading — telling a friend you need space, asking a parent for something, setting a boundary. We'll play the other person so you can practice what to say first.
          </Mini>
          <Input
            value={scenario}
            onChangeText={setScenario}
            placeholder="e.g. Telling my best friend I need space for a while"
            multiline
            style={{ minHeight: 90 }}
          />
          <Button title="Start practicing" onPress={beginScene} disabled={!scenario.trim()} style={{ marginTop: 12 }} />
        </ScrollView>
      </ScreenEnter>
    );
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <Feedback />
      <Confirm />
      <View style={[styles.header, styles.headerStandalone]}>
        <BackButton onPress={startOver} />
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 18, color: palette.text, flex: 1 }} numberOfLines={1}>
          {scenario}
        </Text>
      </View>

      {/* A ScrollView doesn't hug its content the way a plain View does —
          giving it flex:1 unconditionally (as this screen used to) pushed
          the composer all the way to the bottom edge on the first turn
          (no messages yet), directly overlapping the persistent
          crisis-access button fixed at bottom-right (confirmed live: a tap
          aimed at Send landed on the crisis button instead). Same fix as
          conversational-journal.tsx — a plain unflexed View for the empty
          case, only switching to the real scrolling ScrollView once
          there's an actual exchange to scroll. */}
      {messages.length === 0 ? (
        <View style={{ padding: 20 }}>
          <Mini style={{ textAlign: 'center', marginTop: 12 }}>Say your opening line — we'll respond in character.</Mini>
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
          placeholder="What do you say?"
          multiline
          style={{ maxHeight: 100, flex: 1 }}
        />
        {/* fullWidth=false is load-bearing here: Button defaults to
            fullWidth=true (width:'100%'), which inside this flexDirection:
            'row' composer resolves against the whole row's width, not the
            Send button's own content — it rendered as a full-width bar
            sitting on top of the Input instead of a small pill beside it,
            with the Input squeezed to near zero and hidden underneath. */}
        <Button title="Send" size="sm" fullWidth={false} onPress={sendTurn} disabled={!input.trim() || sending} style={{ marginLeft: 8 }} />
      </View>
      {messages.length > 0 && (
        // marginRight clears the persistent crisis-access button (fixed
        // bottom-right, right:18/width:46 — lib/CrisisAccess.tsx) — this
        // button sits flush at the screen's bottom edge with no scroll
        // padding to float the crisis button over instead, unlike most
        // other screens, so a plain marginHorizontal:20 let the crisis
        // button visibly overlap its right edge (confirmed live).
        <Button
          title="Get feedback on this so far"
          variant="ghost"
          onPress={getFeedback}
          disabled={sending}
          style={{ marginLeft: 20, marginRight: 76, marginBottom: 20 }}
        />
      )}
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  // Used both inside `wrap` (not-started view, no extra top padding needed)
  // and standalone (chat view below) via `headerStandalone`, which adds its
  // own top padding since it isn't nested in `wrap` there.
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  headerStandalone: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 14 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 20, paddingBottom: 10 },
  catLogo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
