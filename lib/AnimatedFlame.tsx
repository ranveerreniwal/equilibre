// ============================================================================
// lib/AnimatedFlame.tsx — a continuously flickering streak flame, Duolingo's
// signature "this thing is alive" touch on its own streak counter. Plain
// Animated API (useNativeDriver throughout), same house style as every other
// motion in this app (HatchModal, LevelUpOverlay, NeonGlow) — no Lottie/
// reanimated dependency needed for a flicker this simple.
// ----------------------------------------------------------------------------
// Three independent, differently-timed loops (scale, sway, glow) layered on
// top of each other so the flicker reads as organic rather than a single
// obviously-looping pulse — real fire never breathes in perfect lockstep on
// every axis at once.
// ============================================================================

import React, { useEffect, useRef } from 'react';
import { View, Animated, Easing, StyleSheet } from 'react-native';
import { Icon } from './icons';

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
            opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.08, 0.28] }),
          },
        ]}
      />
      <Animated.View
        style={{
          transform: [
            { scale },
            { rotate: sway.interpolate({ inputRange: [-1, 1], outputRange: ['-6deg', '6deg'] }) },
          ],
        }}
      >
        <Icon name="flame" size={size} color={color} strokeWidth={1.9} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  halo: { position: 'absolute' },
});
