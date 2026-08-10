// ============================================================================
// app/distortion-catcher.tsx — Cognitive Distortion Catcher.
// ----------------------------------------------------------------------------
// Write a worry/thought, get back the one distortion pattern that fits (if
// any) and a gentle reframe. Single-shot, no conversation state — matches
// backend/routes/distortion-catcher.ts's stateless contract exactly.
// ============================================================================

import React, { useState } from 'react';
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
import { recordDistortion } from '../lib/distortionHistory';
import { ScreenEnter } from '../lib/ScreenEnter';

interface DistortionResponse {
  distortion: string | null;
  distortionName: string | null;
  reframe: string | null;
  source: 'ai' | 'template';
}

export default function DistortionCatcher() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { confirm, Confirm } = useConfirm();
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);

  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DistortionResponse | null>(null);

  async function check() {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    await ensureAiConsent(confirm);
    setBusy(true);
    setResult(null);
    const res = await apiPost<DistortionResponse>('/api/distortion-catcher', { text: trimmed, tone: toneState.tone });
    setBusy(false);
    if (!res) {
      show('Could not check that — try again.', 'error');
      return;
    }
    setResult(res);
    if (res.distortionName && res.reframe) {
      recordDistortion(res.distortionName, res.reframe);
    }
  }

  function reset() {
    setText('');
    setResult(null);
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <Feedback />
      <Confirm />
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} />
          <View style={[styles.catLogo, { backgroundColor: colors.rose }]}>
            <Icon name="mind" size={19} color="#fff" />
          </View>
          <Text style={{ fontFamily: typography.serifMedium, fontSize: 22, color: palette.text }}>
            Distortion Catcher
          </Text>
        </View>
        <Mini style={{ marginBottom: 16 }}>
          Write a worry or a thought that's stuck with you. We'll gently point out if it matches a common unhelpful thinking pattern — never a diagnosis, just a nudge to look at it sideways.
        </Mini>

        <Input
          value={text}
          onChangeText={setText}
          placeholder="What's on your mind?"
          multiline
          style={{ minHeight: 100 }}
        />
        <Button title="Check it" onPress={check} loading={busy} disabled={!text.trim()} style={{ marginTop: 12 }} />

        {result && (
          <Card variant="tint" style={{ marginTop: 20 }}>
            {result.distortionName ? (
              <>
                <Mini>Possible pattern</Mini>
                <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 18, color: palette.accent, marginTop: 4 }}>
                  {result.distortionName}
                </Text>
                <Text style={{ fontSize: 14, color: palette.text, lineHeight: 20, marginTop: 10 }}>
                  {result.reframe}
                </Text>
              </>
            ) : (
              <Text style={{ fontSize: 14, color: palette.text, lineHeight: 20 }}>
                Nothing obvious jumped out — sometimes a thought is just a thought. That's okay too.
              </Text>
            )}
            {result.source === 'template' && (
              <Mini style={{ marginTop: 10 }}>Using the offline version right now — still real, just not AI-generated.</Mini>
            )}
            <Button title="Try another" variant="ghost" size="sm" onPress={reset} style={{ marginTop: 12 }} />
          </Card>
        )}
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  catLogo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
