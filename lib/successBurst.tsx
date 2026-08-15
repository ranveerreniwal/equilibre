// ============================================================================
// lib/successBurst.tsx — a real tap-triggered success moment for the
// "Log smoke-free day" / "Drink-free today" / "Vape-free today" family of
// buttons specifically, distinct from Button's own routine press-scale
// (which just reflects the finger being down, not that the action landed).
// ----------------------------------------------------------------------------
// Deliberately its own small hook, not baked into the shared Button
// component — Button is used for dozens of unrelated actions across the
// app, and this is a house-style choice for one specific family of
// affirming, repeatable daily actions, not something every button should
// do. Screens call fire() explicitly at the moment they've confirmed a
// real write happened (never on a same-day repeat/no-op tap), same
// discipline as Tile's pulse and CheckItem's pop only firing on a genuine
// transition.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { haptics } from './haptics';

export function useSuccessBurst() {
  const [burstKey, setBurstKey] = useState(0);
  const bounce = useRef(new Animated.Value(1)).current;

  function fire() {
    haptics.success();
    setBurstKey((k) => k + 1);
    bounce.setValue(1);
    Animated.sequence([
      Animated.timing(bounce, { toValue: 1.08, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      // Same spring values as CheckItem's checkmark pop (lib/ui.tsx) — one
      // consistent "landed" feel across the app's tap-confirmation moments.
      Animated.spring(bounce, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }),
    ]).start();
  }

  return { burstKey, fire, bounceStyle: { transform: [{ scale: bounce }] } };
}

// A ring that expands and fades outward from the button's own bounds.
// Remounted fresh (via the `key` prop below) every time burstKey changes,
// so it can replay on every tap without manual animated-value resets.
export function SuccessBurst({ burstKey, color }: { burstKey: number; color: string }) {
  if (burstKey === 0) return null;
  return <BurstRing key={burstKey} color={color} />;
}

function BurstRing({ color }: { color: string }) {
  const scale = useRef(new Animated.Value(0.7)).current;
  const opacity = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(scale, { toValue: 1.7, duration: 550, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 550, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFillObject,
        {
          borderRadius: 999,
          borderWidth: 2,
          borderColor: color,
          opacity,
          transform: [{ scale }],
        },
      ]}
    />
  );
}
