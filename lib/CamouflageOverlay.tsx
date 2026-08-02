// ============================================================================
// lib/CamouflageOverlay.tsx — mounts Quick Hide's shake listener and decoy
// screen. Same root-mount pattern as CrisisAccess/LevelUpOverlay/
// DoomscrollGuard (app/_layout.tsx) — no per-screen wiring.
// ----------------------------------------------------------------------------
// Only subscribes to the accelerometer while the feature is actually turned
// on in Settings (lib/camouflage.ts's CAMOUFLAGE_PREF_KEY) — otherwise this
// mounts and does nothing, no battery cost for anyone who hasn't opted in.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, StatusBar } from 'react-native';
import { Accelerometer } from 'expo-sensors';
import { getCamouflageEnabled, onCamouflageEnabledChange, isHidden, setHidden, onHiddenChange } from './camouflage';

// Standard shake-detection recipe: watch for the acceleration magnitude
// (gravity removed, so "at rest" reads ~0) crossing a threshold several
// times within a short window — a single jolt (bumping a table) shouldn't
// trigger it, a deliberate shake should.
const SHAKE_THRESHOLD = 1.7;
const SHAKE_PULSES_NEEDED = 3;
const SHAKE_WINDOW_MS = 1000;
const COOLDOWN_MS = 2000;

const DECOY_NOTES = [
  { title: 'Grocery list', body: 'Milk, eggs, bread, coffee, paper towels' },
  { title: 'Homework — due Friday', body: 'Finish reading ch. 4, outline essay' },
  { title: 'Ideas', body: 'Ask about the group project deadline' },
];

export function CamouflageOverlay() {
  const [hidden, setHiddenState] = useState(isHidden());
  const pulseCount = useRef(0);
  const windowStart = useRef(0);
  const lastTrigger = useRef(0);
  const tapCount = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => onHiddenChange(setHiddenState), []);

  // `enabled` mirrors lib/camouflage.ts's reactive pref cache — subscribing
  // (rather than reading it once) is what makes flipping the Settings
  // toggle start/stop shake detection immediately, in the same session,
  // instead of only taking effect on the next app launch.
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    getCamouflageEnabled().then(setEnabled);
    return onCamouflageEnabledChange(setEnabled);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    Accelerometer.setUpdateInterval(100);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      const magnitude = Math.sqrt(x * x + y * y + z * z) - 1; // gravity removed
      const now = Date.now();
      if (magnitude < SHAKE_THRESHOLD) return;
      if (now - lastTrigger.current < COOLDOWN_MS) return;

      if (now - windowStart.current > SHAKE_WINDOW_MS) {
        windowStart.current = now;
        pulseCount.current = 0;
      }
      pulseCount.current += 1;
      if (pulseCount.current >= SHAKE_PULSES_NEEDED) {
        pulseCount.current = 0;
        lastTrigger.current = now;
        setHidden(true);
      }
    });
    return () => sub.remove();
  }, [enabled]);

  function onDecoyTap() {
    tapCount.current += 1;
    if (tapTimer.current) clearTimeout(tapTimer.current);
    if (tapCount.current >= 3) {
      tapCount.current = 0;
      setHidden(false);
      return;
    }
    tapTimer.current = setTimeout(() => { tapCount.current = 0; }, 600);
  }

  if (!hidden) return null;

  return (
    <View style={styles.decoy}>
      <StatusBar barStyle="dark-content" />
      <Pressable style={StyleSheet.absoluteFill} onPress={onDecoyTap}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Notes</Text>
        </View>
        {DECOY_NOTES.map((n) => (
          <View key={n.title} style={styles.noteRow}>
            <Text style={styles.noteTitle}>{n.title}</Text>
            <Text style={styles.noteBody} numberOfLines={1}>{n.body}</Text>
          </View>
        ))}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // Deliberately NOT using the app's theme/palette anywhere in here — the
  // whole point is that this reads as a completely different, boring app.
  decoy: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: '#F5F5F0',
    zIndex: 1000,
  },
  header: {
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#D0D0C8',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1C1C1C',
  },
  noteRow: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#D0D0C8',
  },
  noteTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1C1C1C',
  },
  noteBody: {
    fontSize: 13,
    color: '#6B6B66',
    marginTop: 3,
  },
});
