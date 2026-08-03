// ============================================================================
// lib/petSystem/NeonGlow.tsx — a pulsing colored halo behind a Neon/Mega-
// Neon pet (migration 0058's combine_neon). No new species art needed: this
// is a plain Animated opacity/scale loop on a colored circle placed behind
// whatever's passed as children, same "plain Animated API" house style as
// every other pet-system effect this session (HatchBurst, EggWobble).
// ============================================================================

import React, { useEffect, useRef } from 'react';
import { View, Animated, Easing, StyleSheet } from 'react-native';
import { NEON_GLOW } from './rarity';

export function NeonGlow({ neonLevel, size, children }: { neonLevel: number; size: number; children: React.ReactNode }) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (neonLevel < 1) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [neonLevel]);

  if (neonLevel < 1) return <>{children}</>;

  const glowColor = NEON_GLOW[neonLevel];
  const haloSize = size * 1.25;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[
          styles.halo,
          {
            width: haloSize, height: haloSize, borderRadius: haloSize / 2,
            backgroundColor: glowColor,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.42] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] }) }],
          },
        ]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  halo: { position: 'absolute' },
});
