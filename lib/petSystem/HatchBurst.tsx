// ============================================================================
// lib/petSystem/HatchBurst.tsx — a radial particle burst for the hatch
// reveal (lib/petSystem/HatchModal.tsx). Same "plain Animated API, no new
// dependency" house style as lib/LevelUpOverlay.tsx's petal burst — this is
// a simpler cousin of it (burst-and-fade only, no converging into a shape),
// parameterized by color/count so rarity (lib/petSystem/rarity.ts's
// RARITY_GLOW/RARITY_BURST_COUNT) controls how big the moment feels.
// ============================================================================

import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

interface Particle {
  angle: number;
  distance: number;
  size: number;
  delayMs: number;
}

// `colors`, when passed (Shiny hatches — lib/petSystem/rarity.ts's
// SHINY_RAINBOW), overrides the single `color` per-particle instead of
// tinting every particle the same rarity glow — a burst that's visibly
// multicolored, not just bigger.
export function HatchBurst({ color, colors, count, size = 220 }: { color: string; colors?: string[]; count: number; size?: number }) {
  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: count }, () => ({
        angle: Math.random() * Math.PI * 2,
        distance: size * 0.28 + Math.random() * size * 0.22,
        size: 5 + Math.random() * 7,
        delayMs: Math.random() * 90,
      })),
    [count, size],
  );
  const anims = useRef(particles.map(() => ({ t: new Animated.Value(0), opacity: new Animated.Value(0) }))).current;

  useEffect(() => {
    const seq = anims.map((a, i) =>
      Animated.sequence([
        Animated.delay(particles[i].delayMs),
        Animated.parallel([
          Animated.timing(a.opacity, { toValue: 1, duration: 90, useNativeDriver: true }),
          Animated.timing(a.t, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.sequence([
            Animated.delay(260),
            Animated.timing(a.opacity, { toValue: 0, duration: 260, useNativeDriver: true }),
          ]),
        ]),
      ]),
    );
    Animated.parallel(seq).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {particles.map((p, i) => {
        const a = anims[i];
        const x = a.t.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(p.angle) * p.distance] });
        const y = a.t.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(p.angle) * p.distance] });
        return (
          <Animated.View
            key={i}
            style={[
              styles.particle,
              {
                width: p.size, height: p.size, borderRadius: p.size / 2,
                backgroundColor: colors ? colors[i % colors.length] : color,
                opacity: a.opacity,
                transform: [{ translateX: x }, { translateY: y }],
              },
            ]}
          />
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  particle: { position: 'absolute', top: '50%', left: '50%', marginTop: -6, marginLeft: -6 },
});
