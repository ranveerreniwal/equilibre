// ============================================================================
// lib/petSystem/ShinyAura.tsx — a prismatic halo + twinkling sparkles behind
// a Shiny pet (migration 0064's is_shiny). No new species art needed: same
// "plain Animated overlay behind whatever's passed as children" house style
// as NeonGlow.tsx — composes with it (a pet can be both Shiny AND Neon) by
// nesting, not by touching either component.
// ============================================================================

import React, { useEffect, useRef } from 'react';
import { View, Animated, Easing, StyleSheet } from 'react-native';
import { SHINY_RAINBOW } from './rarity';

const SPARKLE_OFFSETS = [
  { x: -0.42, y: -0.38, delay: 0 },
  { x: 0.4, y: -0.3, delay: 260 },
  { x: -0.34, y: 0.4, delay: 520 },
  { x: 0.44, y: 0.32, delay: 780 },
];

export function ShinyAura({ shiny, size, children }: { shiny: boolean; size: number; children: React.ReactNode }) {
  const hue = useRef(new Animated.Value(0)).current;
  const twinkles = useRef(SPARKLE_OFFSETS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (!shiny) return;
    const haloLoop = Animated.loop(
      Animated.timing(hue, { toValue: SHINY_RAINBOW.length - 1, duration: 2600, easing: Easing.linear, useNativeDriver: true }),
    );
    haloLoop.start();
    const twinkleLoops = twinkles.map((t, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(SPARKLE_OFFSETS[i].delay),
          Animated.timing(t, { toValue: 1, duration: 480, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(t, { toValue: 0, duration: 480, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          Animated.delay(900),
        ]),
      ),
    );
    twinkleLoops.forEach((l) => l.start());
    return () => {
      haloLoop.stop();
      twinkleLoops.forEach((l) => l.stop());
    };
  }, [shiny]);

  if (!shiny) return <>{children}</>;

  const haloSize = size * 1.3;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {SHINY_RAINBOW.map((color, i) => (
        <Animated.View
          key={color}
          style={[
            styles.halo,
            {
              width: haloSize, height: haloSize, borderRadius: haloSize / 2,
              backgroundColor: color,
              opacity: hue.interpolate({
                inputRange: SHINY_RAINBOW.map((_, j) => j),
                outputRange: SHINY_RAINBOW.map((_, j) => (j === i ? 0.32 : 0)),
                extrapolate: 'clamp',
              }),
            },
          ]}
        />
      ))}
      {SPARKLE_OFFSETS.map((s, i) => (
        <Animated.Text
          key={i}
          style={[
            styles.sparkle,
            {
              left: size / 2 + s.x * size - 8,
              top: size / 2 + s.y * size - 8,
              opacity: twinkles[i],
              transform: [{ scale: twinkles[i].interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.1] }) }],
            },
          ]}
        >
          ✨
        </Animated.Text>
      ))}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  halo: { position: 'absolute' },
  sparkle: { position: 'absolute', fontSize: 16 },
});
