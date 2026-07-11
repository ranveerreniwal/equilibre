// ============================================================================
// lib/AnimatedPet.tsx — wraps PetAvatar with idle + one-shot animations so the
// companion/study pet reads as alive rather than a static image.
// ----------------------------------------------------------------------------
// Idle loops port ORIGINAL.html's exact CSS keyframes 1:1:
//   petLazy  — translateY 0→4px, rotate 0→-3deg, 3.2s ease-in-out
//   bob      — translateY 0→-8px, 1.2s ease-in-out
//   petHyper — translateY/rotate/scale jitter, 0.4s ease-in-out
// `trick()` and `react()` are one-shot animations exposed via ref (same
// imperative-handle pattern as SpinWheelHandle) — the idle loop pauses for
// their duration and resumes after.
// ============================================================================

import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import { PetAvatar } from './PetAvatar';
import { PetMood } from './pet';
import { PetSpecies } from './PetAvatar';

export type PetAnim = 'lazy' | 'bob' | 'hyper' | 'none';

export interface AnimatedPetHandle {
  trick: () => void;
  react: () => void;
}

export const AnimatedPet = forwardRef<AnimatedPetHandle, {
  anim: PetAnim;
  mood: PetMood;
  accessories: string[];
  species?: PetSpecies;
  size?: number;
}>(function AnimatedPet({ anim, mood, accessories, species, size }, ref) {
  const translateY = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current; // degrees
  const scale = useRef(new Animated.Value(1)).current;
  const loopRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    loopRef.current?.stop();
    translateY.setValue(0);
    rotate.setValue(0);
    scale.setValue(1);

    const ease = Easing.inOut(Easing.ease);
    let loop: Animated.CompositeAnimation | null = null;

    if (anim === 'lazy') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(translateY, { toValue: 4, duration: 1600, easing: ease, useNativeDriver: true }),
            Animated.timing(rotate, { toValue: -3, duration: 1600, easing: ease, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(translateY, { toValue: 0, duration: 1600, easing: ease, useNativeDriver: true }),
            Animated.timing(rotate, { toValue: 0, duration: 1600, easing: ease, useNativeDriver: true }),
          ]),
        ]),
      );
    } else if (anim === 'bob') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(translateY, { toValue: -8, duration: 600, easing: ease, useNativeDriver: true }),
          Animated.timing(translateY, { toValue: 0, duration: 600, easing: ease, useNativeDriver: true }),
        ]),
      );
    } else if (anim === 'hyper') {
      const beat = (ty: number, rot: number, sc: number) => Animated.parallel([
        Animated.timing(translateY, { toValue: ty, duration: 100, easing: ease, useNativeDriver: true }),
        Animated.timing(rotate, { toValue: rot, duration: 100, easing: ease, useNativeDriver: true }),
        Animated.timing(scale, { toValue: sc, duration: 100, easing: ease, useNativeDriver: true }),
      ]);
      loop = Animated.loop(
        Animated.sequence([
          beat(-10, 8, 1.1),
          beat(0, -8, 1),
          beat(-8, 10, 1.08),
          beat(0, -8, 1),
        ]),
      );
    }

    loop?.start();
    loopRef.current = loop;
    return () => loop?.stop();
  }, [anim]);

  useImperativeHandle(ref, () => ({
    trick() {
      loopRef.current?.stop();
      Animated.parallel([
        Animated.timing(rotate, { toValue: 360, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.sequence([
          Animated.timing(translateY, { toValue: -24, duration: 250, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(translateY, { toValue: 0, duration: 250, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        ]),
      ]).start(() => {
        // Normalize rotate back to 0 (visually identical to 360deg) so the
        // idle loop's relative toValues don't jump when it resumes.
        rotate.setValue(0);
        loopRef.current?.start();
      });
    },
    react() {
      loopRef.current?.stop();
      Animated.sequence([
        Animated.timing(rotate, { toValue: -10, duration: 180, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(rotate, { toValue: 8, duration: 180, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(rotate, { toValue: -6, duration: 160, easing: Easing.linear, useNativeDriver: true }),
        Animated.parallel([
          Animated.timing(rotate, { toValue: 0, duration: 200, easing: Easing.linear, useNativeDriver: true }),
          Animated.timing(translateY, { toValue: 6, duration: 200, easing: Easing.linear, useNativeDriver: true }),
        ]),
      ]).start();
    },
  }));

  const rotateStr = rotate.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] });

  return (
    <Animated.View style={{ transform: [{ translateY }, { rotate: rotateStr }, { scale }] }}>
      <PetAvatar mood={mood} accessories={accessories} species={species} size={size} />
    </Animated.View>
  );
});
