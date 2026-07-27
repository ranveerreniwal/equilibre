// ============================================================================
// app/breathing.tsx — animated 4-7-8 grounding tool.
// ----------------------------------------------------------------------------
// An expanding/contracting circle guides the 4-7-8 pattern: inhale 4s, hold 7s,
// exhale 8s. Runs a few cycles, then awards XP. The animation uses the native
// driver for smoothness. Designed to be usable in a moment of panic — big,
// calm, one clear instruction at a time.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { View, Animated, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Button, BackButton } from '../lib/ui';
import { useFeedback } from '../lib/useFeedback';
import { completeBreathing, XP } from '../lib/actions';

type Phase = 'ready' | 'inhale' | 'hold' | 'exhale' | 'done';
const CYCLES = 3;

export default function Breathing() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();

  const scale = useRef(new Animated.Value(0.5)).current;
  const [phase, setPhase] = useState<Phase>('ready');
  const [cycle, setCycle] = useState(0);
  const running = useRef(false);

  useEffect(() => {
    return () => { running.current = false; };
  }, []);

  function animateTo(toValue: number, duration: number): Promise<void> {
    // L19: see app/tabs/mind.tsx's identical animateTo — isInteraction:false
    // stops this from fighting a navigation gesture started mid-animation.
    return new Promise((resolve) => {
      Animated.timing(scale, { toValue, duration, useNativeDriver: true, isInteraction: false }).start(() => resolve());
    });
  }

  async function runCycle(n: number) {
    if (!running.current || n >= CYCLES) {
      if (running.current) finish();
      return;
    }
    setCycle(n + 1);
    setPhase('inhale');
    await animateTo(1, 4000);
    if (!running.current) return;
    setPhase('hold');
    await new Promise((r) => setTimeout(r, 7000));
    if (!running.current) return;
    setPhase('exhale');
    await animateTo(0.5, 8000);
    if (!running.current) return;
    runCycle(n + 1);
  }

  async function finish() {
    running.current = false;
    setPhase('done');
    const res = await completeBreathing();
    if (res.ok) show(`+${XP.breathing} XP`, 'success');
  }

  function start() {
    running.current = true;
    setCycle(0);
    runCycle(0);
  }

  const label: Record<Phase, string> = {
    ready: 'Tap start when you\'re ready',
    inhale: 'Breathe in…',
    hold: 'Hold…',
    exhale: 'Breathe out…',
    done: 'Well done.',
  };

  return (
    <View style={[styles.wrap, { backgroundColor: palette.bg }]}>
      <Feedback />
      <View style={{ position: 'absolute', top: 60, left: 20 }}>
        <BackButton onPress={() => router.back()} />
      </View>
      <Text variant="title" style={{ textAlign: 'center' }}>4-7-8 Breathing</Text>
      {phase !== 'ready' && phase !== 'done' && (
        <Text variant="muted" style={{ textAlign: 'center', marginTop: 4 }}>
          Cycle {cycle} of {CYCLES}
        </Text>
      )}

      <View style={styles.circleArea}>
        <Animated.View
          style={[
            styles.circle,
            { backgroundColor: palette.accent, transform: [{ scale }] },
          ]}
        />
        <Text style={[styles.phaseLabel, { color: palette.text }]}>{label[phase]}</Text>
      </View>

      {phase === 'ready' && <Button title="Start" onPress={start} />}
      {(phase === 'inhale' || phase === 'hold' || phase === 'exhale') && (
        <Button title="Stop" variant="ghost" onPress={() => { running.current = false; setPhase('ready'); scale.setValue(0.5); }} />
      )}
      {phase === 'done' && <Button title="Done" onPress={() => router.replace('/tabs')} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 20, paddingTop: 70, justifyContent: 'center' },
  circleArea: { height: 320, alignItems: 'center', justifyContent: 'center', marginVertical: 20 },
  circle: { position: 'absolute', width: 220, height: 220, borderRadius: 110, opacity: 0.85 },
  phaseLabel: { fontSize: 20, fontWeight: '700' },
});
