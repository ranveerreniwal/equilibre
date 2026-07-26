// ============================================================================
// lib/LevelUpOverlay.tsx — celebratory overlay for crossing a level boundary.
// ----------------------------------------------------------------------------
// Mounted once at the app root (app/_layout.tsx), same pattern as
// lib/CrisisAccess.tsx, so it can appear over any screen regardless of which
// action triggered the XP award — no per-screen wiring. Driven entirely by
// lib/levelUpBus.ts's onLevelUp(), which already covers every XP-earning
// action in the app (they all funnel through lib/actions.ts's awardXp()).
//
// Built on React Native's built-in Animated API — this project has no
// reanimated/lottie/confetti dependency, and the breathing exercise
// (app/tabs/mind.tsx) and study wheel (lib/SpinWheel.tsx) already establish
// that plain Animated is the house style for this kind of moment.
//
// Pet level (app/tabs/study.tsx's petLevel) is derived from this same XP/
// level, so this one celebration already covers "your pet leveled up too"
// with no separate detection needed.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Pressable, Animated, StyleSheet } from 'react-native';
import { Text } from './ui';
import { colors, typography } from './theme';
import { useTheme } from './ThemeProvider';
import { onLevelUp } from './levelUpBus';
import { useLocalState } from './localStore';
import { TONE_KEY, DEFAULT_TONE } from './trackers';
import { toneText } from './tone';

const PETAL_COUNT = 8;
const AUTO_DISMISS_MS = 3000;

export function LevelUpOverlay() {
  const { palette } = useTheme();
  const [level, setLevel] = useState<number | null>(null);
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);
  const scale = useRef(new Animated.Value(0.8)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const petals = useRef(
    Array.from({ length: PETAL_COUNT }, () => ({
      progress: new Animated.Value(0),
      opacity: new Animated.Value(0),
    })),
  ).current;
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => onLevelUp(setLevel), []);

  useEffect(() => {
    if (level == null) return;

    scale.setValue(0.8);
    opacity.setValue(0);
    petals.forEach((p) => {
      p.progress.setValue(0);
      p.opacity.setValue(0);
    });

    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 6, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();

    Animated.stagger(
      40,
      petals.map((p) =>
        Animated.parallel([
          Animated.timing(p.progress, { toValue: 1, duration: 700, useNativeDriver: true }),
          Animated.sequence([
            Animated.timing(p.opacity, { toValue: 1, duration: 120, useNativeDriver: true }),
            Animated.timing(p.opacity, { toValue: 0, duration: 400, delay: 200, useNativeDriver: true }),
          ]),
        ]),
      ),
    ).start();

    dismissTimer.current = setTimeout(close, AUTO_DISMISS_MS);
    return () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  function close() {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    setLevel(null);
  }

  if (level == null) return null;

  return (
    <Modal transparent visible animationType="fade" onRequestClose={close}>
      <Pressable style={styles.overlay} onPress={close}>
        <View style={styles.anchor}>
          {petals.map((p, i) => {
            const angle = (i / PETAL_COUNT) * Math.PI * 2;
            const dx = Math.cos(angle) * 90;
            const dy = Math.sin(angle) * 90;
            return (
              <Animated.Text
                key={i}
                style={[
                  styles.petal,
                  {
                    opacity: p.opacity,
                    transform: [
                      { translateX: p.progress.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
                      { translateY: p.progress.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) },
                    ],
                  },
                ]}
              >
                🌸
              </Animated.Text>
            );
          })}
          <Animated.View style={[styles.card, { opacity, transform: [{ scale }] }]}>
            <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 36, color: palette.accent }}>
              Level {level}!
            </Text>
            <Text style={styles.subtitle}>
              {toneText(toneState.tone, {
                gentle: 'All that small, steady effort added up.',
                direct: "You put in the work — that's a real level, not a fluke.",
              })}
            </Text>
          </Animated.View>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(26,14,20,0.55)' },
  anchor: { alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: colors.ink,
    borderRadius: 24,
    paddingVertical: 32,
    paddingHorizontal: 40,
    alignItems: 'center',
    minWidth: 220,
  },
  subtitle: { color: 'rgba(255,255,255,.75)', fontSize: 13.5, marginTop: 8, textAlign: 'center', lineHeight: 19 },
  petal: { position: 'absolute', top: '50%', left: '50%', marginTop: -10, marginLeft: -10, fontSize: 20 },
});
