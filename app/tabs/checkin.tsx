// ============================================================================
// app/tabs/checkin.tsx — the 60-second daily check-in.
// ----------------------------------------------------------------------------
// Three quick steps (spec): a mood range slider (1-10), a single goal picker,
// and a one-sentence reflection. Saving inserts a checkin, awards XP, and bumps
// the server-side streak, then routes home.
// ============================================================================

import React, { useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import Slider from '@react-native-community/slider';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, ErrorText, BackButton } from '../../lib/ui';
import { useFeedback } from '../../lib/useFeedback';
import { saveCheckin, XP } from '../../lib/actions';

const GOALS = ['Mindfulness', 'Fitness', 'Connection', 'Learning', 'Rest'];

export default function Checkin() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();

  const [mood, setMood] = useState(5);
  const [goal, setGoal] = useState('');
  const [reflection, setReflection] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!goal) return setError('Pick one goal for today.');
    if (!reflection.trim()) return setError('Add a one-sentence reflection.');
    setBusy(true);
    const res = await saveCheckin(mood, goal, reflection.trim());
    setBusy(false);
    if (!res.ok) return setError(res.error);
    show(`+${XP.checkin} XP`, 'success');
    setTimeout(() => router.replace('/tabs'), 700);
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">60-second check-in</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 20 }}>A quick pulse on your day.</Text>

      {/* Mood slider */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text variant="label">How's your mood right now?</Text>
        <Text style={{ fontSize: 32, fontWeight: '800', color: palette.accent, textAlign: 'center', marginVertical: 8 }}>
          {mood}<Text style={{ fontSize: 16, color: palette.textMuted }}> / 10</Text>
        </Text>
        <Slider
          minimumValue={1}
          maximumValue={10}
          step={1}
          value={mood}
          onValueChange={setMood}
          minimumTrackTintColor={palette.accent}
          maximumTrackTintColor={palette.border}
          thumbTintColor={palette.accent}
        />
      </View>

      {/* Goal picker */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text variant="label" style={{ marginBottom: 10 }}>One goal for today</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {GOALS.map((g) => {
            const active = goal === g;
            return (
              <Pressable
                key={g}
                onPress={() => setGoal(g)}
                style={{
                  paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999,
                  borderWidth: 1.5,
                  borderColor: active ? palette.accent : palette.border,
                  backgroundColor: active ? palette.accent : 'transparent',
                }}
              >
                <Text style={{ color: active ? palette.accentInk : palette.text, fontWeight: '600', fontSize: 13 }}>
                  {g}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Reflection */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text variant="label" style={{ marginBottom: 8 }}>One sentence</Text>
        <Input
          placeholder="Today I feel..."
          value={reflection}
          onChangeText={setReflection}
          multiline
          style={{ height: 70, textAlignVertical: 'top' }}
        />
      </View>

      <ErrorText>{error}</ErrorText>
      <Button title="Save check-in" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
});
