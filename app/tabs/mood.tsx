// ============================================================================
// app/tabs/mood.tsx — quick mood log (5 faces → stored 1-10 scale).
// ----------------------------------------------------------------------------
// A fast tap-one-face log for moments you don't want the full check-in. Each
// face maps to a point on the 1-10 mood scale so it feeds the same data used by
// the pet's mood-mirroring and the weekly reflection.
// ============================================================================

import React, { useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, BackButton } from '../../lib/ui';
import { useFeedback } from '../../lib/useFeedback';
import { logMood, XP } from '../../lib/actions';
import { useLocalState } from '../../lib/localStore';
import { MIND_KEY, DEFAULT_MIND } from '../../lib/trackers';

const FACES = [
  { glyph: '😢', label: 'Rough', score: 2 },
  { glyph: '😐', label: 'Meh', score: 4 },
  { glyph: '🙂', label: 'Okay', score: 6 },
  { glyph: '😊', label: 'Good', score: 8 },
  { glyph: '🤩', label: 'Great', score: 10 },
];

export default function Mood() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const [busy, setBusy] = useState(false);
  // Shared with mind.tsx's own mood picker — both write here so Home's
  // Emotional Wellbeing tile reflects whichever surface the user actually used.
  const [, setMindState] = useLocalState(MIND_KEY, DEFAULT_MIND);

  async function pick(label: string, score: number) {
    if (busy) return;
    setBusy(true);
    const res = await logMood(score);
    setBusy(false);
    if (!res.ok) return show(res.error, 'error');
    setMindState((prev) => ({ ...prev, lastMoodLabel: label, lastMoodAt: Date.now(), moodCount: prev.moodCount + 1 }));
    show(`+${XP.mood} XP`, 'success');
    setTimeout(() => router.replace('/tabs'), 700);
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">How are you feeling?</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 24 }}>Tap the face that fits right now.</Text>

      <View style={{ gap: 12 }}>
        {FACES.map((f) => (
          <Pressable
            key={f.label}
            onPress={() => pick(f.label, f.score)}
            style={({ pressed }) => [
              styles.face,
              { backgroundColor: pressed ? palette.surfaceAlt : palette.surface, borderColor: palette.border },
            ]}
          >
            <Text style={{ fontSize: 34 }}>{f.glyph}</Text>
            <Text style={{ fontSize: 16, fontWeight: '700', color: palette.text, marginLeft: 16 }}>
              {f.label}
            </Text>
          </Pressable>
        ))}
      </View>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  face: {
    flexDirection: 'row', alignItems: 'center',
    padding: 18, borderRadius: 16, borderWidth: 1,
  },
});
