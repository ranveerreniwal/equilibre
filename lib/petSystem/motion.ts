// ============================================================================
// lib/petSystem/motion.ts — the trick/body-motion engine shared by every pet
// species. Fox.tsx intentionally did NOT extract this on its own (see that
// file's header comment) — guessing the shared shape before a second animal
// existed would've meant guessing wrong. Now that Panda needs the exact same
// choreography, the extraction is real: this is pure body-transform logic
// (translate/rotate/scale on a wrapping group), with zero references to any
// species' specific shapes. Fox.tsx itself is left untouched — it's already
// approved and committed, and there's no reason to risk it in a refactor.
//
// A species component still owns its own idle values (breathe, blink,
// tail wag, sway) and its own SVG — those differ per animal (a penguin
// doesn't wag a tail; an owl's "breathe" might be a head bob instead). This
// engine only owns the whole-body trick transform, and calls back into the
// species' own stopIdleLoops/resumeIdleLoops so trick playback still pauses
// and resumes idle behavior correctly.
// ============================================================================

import { useEffect, useRef } from 'react';
import {
  useSharedValue, useAnimatedStyle, useAnimatedProps,
  withTiming, withSpring, withSequence, withDelay, withRepeat,
  Easing, runOnJS, cancelAnimation,
} from 'react-native-reanimated';
import { PetMood } from './moodEngine';

export const SETTLE_SPRING = { damping: 15, stiffness: 140, mass: 1 };
export const EASE_OUT = Easing.out(Easing.quad);
export const EASE_IN = Easing.in(Easing.quad);
export const EASE_INOUT = Easing.inOut(Easing.quad);
export const EASE_SIN = Easing.inOut(Easing.sin);

export const EYE_OPEN = 1;
export const EYE_CLOSED = 0.05;
export const EYE_HALF = 0.45; // sleepy/sad "droopy" resting state, not a blink

// A small 4-point star, centered on its own origin — each placement only
// needs a `transform="translate(x y)"`.
export const SPARKLE_PATH = 'M0 -9 L2.4 -2.4 L9 0 L2.4 2.4 L0 9 L-2.4 2.4 L-9 0 L-2.4 -2.4 Z';

export type PetTrick = 'pounce' | 'spin' | 'shake' | 'jump' | 'bow' | 'stretch' | 'dance' | 'backflip';
export const PET_TRICKS: PetTrick[] = ['pounce', 'spin', 'shake', 'jump', 'bow', 'stretch', 'dance', 'backflip'];

export interface PetHandle {
  playTrick: (trick: PetTrick) => void;
  sadReact: () => void;
}

export function useTrickEngine() {
  const bodyX = useSharedValue(0);
  const bodyY = useSharedValue(0);
  const bodyRotate = useSharedValue(0);
  const bodyScaleX = useSharedValue(1);
  const bodyScaleY = useSharedValue(1);
  const sparkleBurst = useSharedValue(0);

  const outerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: bodyX.value },
      { translateY: bodyY.value },
      { rotate: `${bodyRotate.value}deg` },
      { scaleX: bodyScaleX.value },
      { scaleY: bodyScaleY.value },
    ],
  }));
  // Opacity-only flash so it reads as a burst of light around the pet
  // rather than a shape that visibly pops in size.
  const sparkleAnimatedProps = useAnimatedProps(() => ({ opacity: sparkleBurst.value }));

  function settle(resumeIdleLoops: () => void) {
    bodyX.value = 0;
    bodyY.value = 0;
    bodyRotate.value = 0;
    bodyScaleX.value = 1;
    bodyScaleY.value = 1;
    resumeIdleLoops();
  }

  function playTrick(trick: PetTrick, stopIdleLoops: () => void, resumeIdleLoops: () => void) {
    stopIdleLoops();
    // Must carry its own 'worklet' directive: it's called from inside the
    // withSpring/withTiming completion callbacks below, which run on the UI
    // thread. Without this, Reanimated can't call it synchronously there —
    // this exact bug ("Tried to synchronously call a non-worklet function
    // `onSettle`") shipped across every species built on this engine before
    // being caught, since it only reproduces when a trick actually settles.
    const onSettle = () => {
      'worklet';
      runOnJS(settle)(resumeIdleLoops);
    };

    // Flash-in/fade-out, timed to land at a trick's peak moment.
    const burst = (delayMs: number) => {
      sparkleBurst.value = withDelay(
        delayMs,
        withSequence(
          withTiming(1, { duration: 70, easing: EASE_OUT }),
          withTiming(0, { duration: 420, easing: EASE_OUT }),
        ),
      );
    };

    if (trick === 'pounce') {
      // Big crouch, a real committed lunge forward, real air.
      bodyScaleY.value = withSequence(
        withTiming(0.68, { duration: 130, easing: EASE_OUT }),
        withTiming(1.2, { duration: 170, easing: EASE_INOUT }),
        withTiming(0.82, { duration: 150, easing: EASE_IN }),
        withSpring(1, SETTLE_SPRING, (finished) => { if (finished) onSettle(); }),
      );
      bodyScaleX.value = withSequence(
        withTiming(1.28, { duration: 130, easing: EASE_OUT }),
        withTiming(0.82, { duration: 170, easing: EASE_INOUT }),
        withSpring(1, SETTLE_SPRING),
      );
      bodyX.value = withSequence(
        withDelay(130, withTiming(42, { duration: 190, easing: EASE_OUT })),
        withSpring(0, SETTLE_SPRING),
      );
      bodyY.value = withSequence(
        withDelay(130, withTiming(-32, { duration: 190, easing: EASE_OUT })),
        withTiming(0, { duration: 160, easing: EASE_IN }),
      );
      burst(130);
    } else if (trick === 'spin') {
      bodyRotate.value = withSequence(
        withTiming(-24, { duration: 90, easing: EASE_OUT }), // wind-up
        withTiming(340, { duration: 360, easing: Easing.inOut(Easing.cubic) }),
        withSpring(360, SETTLE_SPRING, (finished) => { if (finished) onSettle(); }),
      );
      bodyY.value = withSequence(
        withDelay(90, withTiming(-26, { duration: 210, easing: EASE_OUT })),
        withTiming(0, { duration: 200, easing: EASE_IN }),
      );
      bodyScaleY.value = withSequence(
        withDelay(90, withTiming(1.1, { duration: 210, easing: EASE_OUT })),
        withTiming(1, { duration: 200, easing: EASE_IN }),
      );
      burst(280);
    } else if (trick === 'shake') {
      bodyRotate.value = withSequence(
        withTiming(18, { duration: 60, easing: EASE_OUT }),
        withTiming(-18, { duration: 75, easing: EASE_INOUT }),
        withTiming(15, { duration: 75, easing: EASE_INOUT }),
        withTiming(-12, { duration: 75, easing: EASE_INOUT }),
        withTiming(8, { duration: 75, easing: EASE_INOUT }),
        withSpring(0, SETTLE_SPRING, (finished) => { if (finished) onSettle(); }),
      );
    } else if (trick === 'jump') {
      bodyScaleY.value = withSequence(
        withTiming(0.76, { duration: 120, easing: EASE_OUT }), // crouch
        withTiming(1.22, { duration: 190, easing: EASE_INOUT }), // launch stretch
        withTiming(0.8, { duration: 220, easing: EASE_INOUT }), // land squash
        withSpring(1, SETTLE_SPRING, (finished) => { if (finished) onSettle(); }),
      );
      bodyScaleX.value = withSequence(
        withTiming(1.22, { duration: 120, easing: EASE_OUT }),
        withTiming(0.82, { duration: 190, easing: EASE_INOUT }),
        withTiming(1.18, { duration: 220, easing: EASE_INOUT }),
        withSpring(1, SETTLE_SPRING),
      );
      bodyY.value = withSequence(
        withDelay(120, withTiming(-56, { duration: 190, easing: EASE_OUT })),
        withTiming(0, { duration: 220, easing: EASE_IN }),
      );
      burst(310);
    } else if (trick === 'bow') {
      bodyRotate.value = withSequence(
        withTiming(28, { duration: 230, easing: EASE_OUT }),
        withDelay(260, withSpring(0, SETTLE_SPRING, (finished) => { if (finished) onSettle(); })),
      );
      bodyY.value = withSequence(
        withTiming(18, { duration: 230, easing: EASE_OUT }),
        withDelay(260, withSpring(0, SETTLE_SPRING)),
      );
      bodyScaleY.value = withSequence(
        withTiming(0.88, { duration: 230, easing: EASE_OUT }),
        withDelay(260, withSpring(1, SETTLE_SPRING)),
      );
    } else if (trick === 'stretch') {
      bodyScaleY.value = withSequence(
        withTiming(0.86, { duration: 140, easing: EASE_OUT }),
        withTiming(1.3, { duration: 400, easing: Easing.inOut(Easing.cubic) }),
        withDelay(240, withSpring(1, SETTLE_SPRING, (finished) => { if (finished) onSettle(); })),
      );
      bodyScaleX.value = withSequence(
        withTiming(0.8, { duration: 400, easing: Easing.inOut(Easing.cubic) }),
        withDelay(240, withSpring(1, SETTLE_SPRING)),
      );
    } else if (trick === 'dance') {
      const beat = (rot: number, duration: number) => withTiming(rot, { duration, easing: EASE_SIN });
      const hop = (y: number, duration: number) => withTiming(y, { duration, easing: EASE_SIN });
      bodyRotate.value = withSequence(
        beat(-20, 170), beat(20, 170), beat(-18, 170), beat(18, 170), beat(-14, 170), beat(14, 170),
        withSpring(0, SETTLE_SPRING, (finished) => { if (finished) onSettle(); }),
      );
      bodyY.value = withSequence(
        hop(-14, 170), hop(0, 170), hop(-14, 170), hop(0, 170), hop(-10, 170), hop(0, 170),
        withSpring(0, SETTLE_SPRING),
      );
    } else if (trick === 'backflip') {
      // The showpiece — biggest air, tightest flip, sparkle at the peak.
      bodyScaleY.value = withSequence(
        withTiming(0.7, { duration: 120, easing: EASE_OUT }),
        withTiming(1.15, { duration: 180, easing: EASE_INOUT }),
        withTiming(0.8, { duration: 240, easing: EASE_IN }),
        withSpring(1, SETTLE_SPRING, (finished) => { if (finished) onSettle(); }),
      );
      bodyScaleX.value = withSequence(
        withTiming(1.24, { duration: 120, easing: EASE_OUT }),
        withTiming(0.88, { duration: 180, easing: EASE_INOUT }),
        withTiming(1.16, { duration: 240, easing: EASE_IN }),
        withSpring(1, SETTLE_SPRING),
      );
      bodyY.value = withSequence(
        withDelay(120, withTiming(-80, { duration: 280, easing: EASE_OUT })),
        withTiming(0, { duration: 240, easing: EASE_IN }),
      );
      bodyRotate.value = withSequence(
        withDelay(120, withTiming(-360, { duration: 420, easing: Easing.inOut(Easing.cubic) })),
        withSpring(0, SETTLE_SPRING),
      );
      burst(340);
    }
  }

  function sadReact(stopIdleLoops: () => void, resumeIdleLoops: () => void) {
    stopIdleLoops();
    bodyRotate.value = withSequence(
      withTiming(-9, { duration: 90, easing: EASE_OUT }),
      withSpring(0, SETTLE_SPRING),
    );
    bodyY.value = withSequence(
      withTiming(5, { duration: 140, easing: EASE_OUT }),
      withSpring(0, SETTLE_SPRING, (finished) => { if (finished) runOnJS(resumeIdleLoops)(); }),
    );
  }

  return {
    bodyX, bodyY, bodyRotate, bodyScaleX, bodyScaleY, sparkleBurst,
    outerAnimatedStyle, sparkleAnimatedProps,
    playTrick, sadReact,
  };
}

export type Expression = PetMood | 'sad';
export const MOUTH_EXPRESSIONS: Expression[] = ['sad', 'happy', 'content', 'sleepy'];

// The idle behaviors every sitting-pet species shares: breathing squash/
// stretch, organic blinking, a mood-driven mouth cross-fade, and (for
// species that have one) a wagging tail plus a sleepy full-body sway.
// `hasTail: false` (owl, penguin, frog, ...) just skips animating tailWag —
// the shared value still exists but stays at rest, harmless if the species'
// SVG doesn't reference it.
export function useIdleLoops(mood: PetMood, sad: boolean, hasTail: boolean = true) {
  const breathe = useSharedValue(0);
  const eyeOpenL = useSharedValue(EYE_OPEN);
  const eyeOpenR = useSharedValue(EYE_OPEN);
  const tailWag = useSharedValue(0);
  const bodySway = useSharedValue(0);

  const mouthSad = useSharedValue(sad ? 1 : mood === 'sleepy' ? 0 : 0);
  const mouthHappy = useSharedValue(!sad && mood === 'happy' ? 1 : 0);
  const mouthContent = useSharedValue(!sad && mood === 'content' ? 1 : 0);
  const mouthSleepy = useSharedValue(!sad && mood === 'sleepy' ? 1 : 0);

  const idleActiveRef = useRef(true);
  const blinkTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  useEffect(() => {
    const duration = mood === 'happy' ? 900 : mood === 'content' ? 1200 : 1600;
    breathe.value = withTiming(0, { duration: 220, easing: EASE_OUT }, (finished) => {
      if (finished && idleActiveRef.current) {
        breathe.value = withRepeat(
          withSequence(
            withTiming(1, { duration, easing: EASE_SIN }),
            withTiming(0, { duration, easing: EASE_SIN }),
          ),
          -1,
        );
      }
    });
  }, [mood]);

  useEffect(() => {
    const restVal = sad || mood === 'sleepy' ? EYE_HALF : EYE_OPEN;
    eyeOpenL.value = withTiming(restVal, { duration: 240, easing: EASE_INOUT });
    eyeOpenR.value = withTiming(restVal, { duration: 240, easing: EASE_INOUT });

    function scheduleBlink() {
      const delay = 2400 + Math.random() * 3200;
      blinkTimeoutRef.current = setTimeout(() => {
        if (!mountedRef.current) return;
        eyeOpenL.value = withSequence(
          withTiming(EYE_CLOSED, { duration: 80, easing: EASE_OUT }),
          withTiming(restVal, { duration: 130, easing: EASE_OUT }),
        );
        eyeOpenR.value = withSequence(
          withTiming(EYE_CLOSED, { duration: 80, easing: EASE_OUT }),
          withTiming(restVal, { duration: 130, easing: EASE_OUT }),
        );
        scheduleBlink();
      }, delay);
    }
    scheduleBlink();
    return () => { if (blinkTimeoutRef.current) clearTimeout(blinkTimeoutRef.current); };
  }, [mood, sad]);

  useEffect(() => {
    const shouldWag = hasTail && !sad && mood !== 'sleepy';
    tailWag.value = withTiming(0, { duration: 200, easing: EASE_OUT }, (finished) => {
      if (finished && shouldWag && idleActiveRef.current) {
        const duration = mood === 'happy' ? 420 : 650;
        tailWag.value = withRepeat(
          withSequence(
            withTiming(1, { duration, easing: EASE_SIN }),
            withTiming(-1, { duration, easing: EASE_SIN }),
          ),
          -1,
        );
      }
    });
  }, [mood, sad, hasTail]);

  useEffect(() => {
    const expr: Expression = sad ? 'sad' : mood;
    const duration = 260;
    mouthSad.value = withTiming(expr === 'sad' ? 1 : 0, { duration, easing: EASE_INOUT });
    mouthHappy.value = withTiming(expr === 'happy' ? 1 : 0, { duration, easing: EASE_INOUT });
    mouthContent.value = withTiming(expr === 'content' ? 1 : 0, { duration, easing: EASE_INOUT });
    mouthSleepy.value = withTiming(expr === 'sleepy' ? 1 : 0, { duration, easing: EASE_INOUT });
  }, [mood, sad]);

  useEffect(() => {
    const shouldSway = mood === 'sleepy' && !sad;
    bodySway.value = withTiming(0, { duration: 260, easing: EASE_OUT }, (finished) => {
      if (finished && shouldSway && idleActiveRef.current) {
        bodySway.value = withRepeat(
          withSequence(
            withTiming(1, { duration: 1800, easing: EASE_SIN }),
            withTiming(0, { duration: 1800, easing: EASE_SIN }),
          ),
          -1,
        );
      }
    });
  }, [mood, sad]);

  function stopIdleLoops() {
    idleActiveRef.current = false;
    cancelAnimation(breathe);
    cancelAnimation(tailWag);
    cancelAnimation(bodySway);
  }
  function resumeIdleLoops() {
    idleActiveRef.current = true;
    const breatheDuration = mood === 'happy' ? 900 : mood === 'content' ? 1200 : 1600;
    breathe.value = withRepeat(
      withSequence(
        withTiming(1, { duration: breatheDuration, easing: EASE_SIN }),
        withTiming(0, { duration: breatheDuration, easing: EASE_SIN }),
      ),
      -1,
    );
    if (hasTail && !sad && mood !== 'sleepy') {
      const tailDuration = mood === 'happy' ? 420 : 650;
      tailWag.value = withRepeat(
        withSequence(
          withTiming(1, { duration: tailDuration, easing: EASE_SIN }),
          withTiming(-1, { duration: tailDuration, easing: EASE_SIN }),
        ),
        -1,
      );
    }
    if (mood === 'sleepy' && !sad) {
      bodySway.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1800, easing: EASE_SIN }),
          withTiming(0, { duration: 1800, easing: EASE_SIN }),
        ),
        -1,
      );
    }
  }

  const innerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${bodySway.value * -4}deg` },
      { scaleX: 1 - breathe.value * 0.035 },
      { scaleY: 1 + breathe.value * 0.07 },
    ],
  }));
  // Must carry its own 'worklet' directive — it's called from inside the UI-
  // thread useAnimatedProps callbacks below, not auto-workletized like those
  // hook callbacks themselves are.
  const eyeAnimatedPropsFor = (cx: number, cy: number, openVal: { value: number }) => {
    'worklet';
    return { transform: `translate(${cx} ${cy}) scale(1 ${openVal.value}) translate(${-cx} ${-cy})` };
  };

  return {
    breathe, eyeOpenL, eyeOpenR, tailWag, bodySway,
    mouthSad, mouthHappy, mouthContent, mouthSleepy,
    innerAnimatedStyle, eyeAnimatedPropsFor,
    stopIdleLoops, resumeIdleLoops,
  };
}
