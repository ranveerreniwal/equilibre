// ============================================================================
// lib/AnimatedFlame.tsx — a continuously flickering streak flame, Duolingo's
// signature "this thing is alive" touch on its own streak counter, redrawn
// as a real two-tone flame silhouette (deep pink outer body, lighter pink
// inner core) instead of a thin outline glyph — the bold filled shape is
// what actually reads as "fire" at a glance, the way Duolingo's does.
// ----------------------------------------------------------------------------
// Plain Animated API (useNativeDriver throughout), same house style as every
// other motion in this app (HatchModal, LevelUpOverlay, NeonGlow) — no
// Lottie/reanimated dependency needed for a flicker this simple. Three
// independent, differently-timed loops (scale, sway, glow) layered on top of
// each other so the flicker reads as organic rather than a single obviously-
// looping pulse — real fire never breathes in perfect lockstep on every axis
// at once.
// ============================================================================

import React, { useEffect, useRef } from 'react';
import { View, Animated, Easing, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from './theme';

// Outer body: a leaning teardrop with a small back-curl near the top, wider
// and rounder at the base — the classic "fire" silhouette. Inner core: a
// smaller, simpler version of the same shape sitting low and centered,
// exactly where a flame's brightest point actually is.
const OUTER_PATH =
  'M50 5C50 5 25 32 20 56C16 75 20 95 34 106C44 114 60 114 70 106' +
  'C82 97 88 82 84 64C81 50 70 42 63 30C60 40 56 34 55 22C54 14 52 8 50 5Z';
const INNER_PATH =
  'M50 46C50 46 38 60 36 74C34 85 39 94 48 98C54 100 60 98 63 93' +
  'C67 87 68 80 65 72C62 65 56 62 53 55C52 60 50 56 50 46Z';

export function AnimatedFlame({ size = 16, color, active = true }: { size?: number; color: string; active?: boolean }) {
  const scale = useRef(new Animated.Value(1)).current;
  const sway = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return;
    const scaleLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.12, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(scale, { toValue: 0.94, duration: 380, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1.05, duration: 340, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(sway, { toValue: -1, duration: 950, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 560, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 640, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    scaleLoop.start();
    swayLoop.start();
    glowLoop.start();
    return () => {
      scaleLoop.stop();
      swayLoop.stop();
      glowLoop.stop();
    };
  }, [active]);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[
          styles.halo,
          {
            width: size * 1.8, height: size * 1.8, borderRadius: size,
            backgroundColor: color,
            opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.1, 0.32] }),
          },
        ]}
      />
      <Animated.View
        style={{
          transform: [
            { scale },
            { rotate: sway.interpolate({ inputRange: [-1, 1], outputRange: ['-7deg', '7deg'] }) },
          ],
        }}
      >
        <Svg width={size} height={size} viewBox="0 0 100 120">
          <Path d={OUTER_PATH} fill={color} />
          <Path d={INNER_PATH} fill={colors.blushDeep} />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  halo: { position: 'absolute' },
});
