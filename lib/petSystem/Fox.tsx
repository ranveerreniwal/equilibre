// ============================================================================
// lib/petSystem/Fox.tsx — the Fox companion: a real body (not just a head),
// idle breathing + blinking, mood-driven expression, and a small trick
// catalogue. Built on react-native-reanimated (worklets, UI-thread driven)
// — every part (body, head, ears, tail, eyes) is its own
// Animated.createAnimatedComponent(...) SVG element driven by its own
// useSharedValue, so parts can move independently of each other.
//
// Trick set redesigned from 19 down to 8 at the same time as this migration
// — the old list had several near-duplicates (spin/twirl/spiral were all
// "big rotation," shake/wobble/wiggle were all "small oscillation,"
// jump/bounce/victoryHop/pounce were all "vertical hop"). Fewer, more
// distinct tricks reads as a better set than more overlapping ones:
// Pounce (fox-specific — real foxes do a signature mousing pounce), Spin,
// Shake, Jump, Bow, Stretch, Dance, Backflip.
//
// Colors are real fox coloring (rust/orange, cream face, black legs/ear
// backs), not the app's pink/rose brand palette — the mascot doesn't need to
// match app chrome, it needs to read as the actual animal. Still fixed, not
// theme-derived: it sits on a Card whose background already adapts, and this
// palette has enough contrast against both a light and a near-black card.
//
// This is intentionally NOT yet generalized into a shared multi-animal
// "trick controller" — that abstraction should be designed from what's
// actually common across two or more real animals, not guessed in advance.
// ============================================================================

import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import Animated, {
  useSharedValue, useAnimatedProps, useAnimatedStyle,
  withTiming, withSpring, withSequence, withDelay, withRepeat,
  Easing, runOnJS, cancelAnimation,
} from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

// Fixed per-expression mouth shapes — cross-faded via opacity (below) rather
// than swapping `d` directly, since SVG path data can't be interpolated.
const MOUTH_PATHS = {
  sad: 'M64 106 Q80 98 96 106',
  happy: 'M62 98 Q80 116 98 98',
  content: 'M66 102 Q80 110 94 102',
  sleepy: 'M66 104 L94 104',
} as const;
type Expression = keyof typeof MOUTH_PATHS;

// A small 4-point star, centered on its own origin so each instance below
// only needs a `transform="translate(x y)"` to place it.
const SPARKLE_PATH = 'M0 -9 L2.4 -2.4 L9 0 L2.4 2.4 L0 9 L-2.4 2.4 L-9 0 L-2.4 -2.4 Z';

// Tuned once, used everywhere a trick settles back to rest. Reanimated
// springs are damping/stiffness/mass, not RN Animated's legacy
// friction/tension — this is the worklet-world equivalent of the tightened
// friction-7/tension-60 pair from the previous pass: a confident settle
// with a little natural overshoot, not a loose jittery bounce.
const SETTLE_SPRING = { damping: 15, stiffness: 140, mass: 1 };

export type FoxTrick = 'pounce' | 'spin' | 'shake' | 'jump' | 'bow' | 'stretch' | 'dance' | 'backflip';
export const FOX_TRICKS: FoxTrick[] = ['pounce', 'spin', 'shake', 'jump', 'bow', 'stretch', 'dance', 'backflip'];

export interface FoxHandle {
  playTrick: (trick: FoxTrick) => void;
  sadReact: () => void;
}

const EYE_OPEN = 1;
const EYE_CLOSED = 0.05;
const EYE_HALF = 0.45; // sleepy/sad "droopy" resting state, not a blink

const EASE_OUT = Easing.out(Easing.quad);
const EASE_IN = Easing.in(Easing.quad);
const EASE_INOUT = Easing.inOut(Easing.quad);
const EASE_SIN = Easing.inOut(Easing.sin);

export const Fox = React.memo(forwardRef<FoxHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Fox({ mood, sad = false, size = 170 }, ref) {
    const furFox = '#E8703A';  // rust-orange body/head
    const furDeep = '#B84A1E'; // deeper rust — ear backs
    const patch = '#FFF8EE';   // cream face/chest/belly
    const sock = '#241812';    // near-black legs
    const ink = '#2A1005';     // eyes/nose/mouth

    // ---- idle: breathe + blink (the two required idle behaviors) ----------
    const breathe = useSharedValue(0);
    const eyeOpenL = useSharedValue(EYE_OPEN);
    const eyeOpenR = useSharedValue(EYE_OPEN);
    const tailWag = useSharedValue(0);
    const bodySway = useSharedValue(0); // sleepy-only slow lean

    // ---- mouth: cross-faded expression, not a swapped `d` string -----------
    const initialExpression: Expression = sad ? 'sad' : mood;
    const mouthSad = useSharedValue(initialExpression === 'sad' ? 1 : 0);
    const mouthHappy = useSharedValue(initialExpression === 'happy' ? 1 : 0);
    const mouthContent = useSharedValue(initialExpression === 'content' ? 1 : 0);
    const mouthSleepy = useSharedValue(initialExpression === 'sleepy' ? 1 : 0);

    // ---- trick / reaction channels -----------------------------------------
    const bodyX = useSharedValue(0);
    const bodyY = useSharedValue(0);
    const bodyRotate = useSharedValue(0);
    const bodyScaleX = useSharedValue(1);
    const bodyScaleY = useSharedValue(1);
    // A quick flash-in/fade-out burst, fired at the peak of the showcase
    // tricks (jump, backflip, spin, pounce) — the "juice" that a body
    // moving through correct anticipation/follow-through still doesn't
    // supply on its own at this render size.
    const sparkleBurst = useSharedValue(0);

    const idleActiveRef = useRef(true);
    const blinkTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const mountedRef = useRef(true);
    useEffect(() => () => { mountedRef.current = false; }, []);

    // Breathing: real squash/stretch (Y grows more than X shrinks), a little
    // faster/deeper when happy. On a mood change, ease the current value down
    // to 0 first instead of snapping — the loop restarts from a value the eye
    // never sees jump.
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

    // Blinking: organic random-ish timing, not a fixed loop. Driven through a
    // scale transform rather than animating the eye's own ry directly. The
    // resting openness itself eases across a mood change (e.g. open -> half
    // for sleepy) instead of snapping — only the blink itself is a fast,
    // deliberate snap-shut.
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

    // Tail: gentle wag when content/happy, still when sleepy or sad. Eases to
    // rest before (re)starting the loop, same reasoning as breathing above.
    useEffect(() => {
      const shouldWag = !sad && mood !== 'sleepy';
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
    }, [mood, sad]);

    // Mouth: cross-fade to the new expression rather than swapping `d` — all
    // four channels animate every time, so the outgoing shape fades out
    // while the incoming one fades in simultaneously, not sequentially.
    useEffect(() => {
      const expr: Expression = sad ? 'sad' : mood;
      const duration = 260;
      mouthSad.value = withTiming(expr === 'sad' ? 1 : 0, { duration, easing: EASE_INOUT });
      mouthHappy.value = withTiming(expr === 'happy' ? 1 : 0, { duration, easing: EASE_INOUT });
      mouthContent.value = withTiming(expr === 'content' ? 1 : 0, { duration, easing: EASE_INOUT });
      mouthSleepy.value = withTiming(expr === 'sleepy' ? 1 : 0, { duration, easing: EASE_INOUT });
    }, [mood, sad]);

    // Sleepy droop: slow whole-body lean, only when sleepy and not mid-trick.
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
      if (!sad && mood !== 'sleepy') {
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

    function settle() {
      bodyX.value = 0;
      bodyY.value = 0;
      bodyRotate.value = 0;
      bodyScaleX.value = 1;
      bodyScaleY.value = 1;
      resumeIdleLoops();
    }

    useImperativeHandle(ref, () => ({
      playTrick(trick: FoxTrick) {
        stopIdleLoops();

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
          // Bigger crouch, a real committed lunge forward, bigger air.
          bodyScaleY.value = withSequence(
            withTiming(0.68, { duration: 130, easing: EASE_OUT }),
            withTiming(1.2, { duration: 170, easing: EASE_INOUT }),
            withTiming(0.82, { duration: 150, easing: EASE_IN }),
            withSpring(1, SETTLE_SPRING, (finished) => { if (finished) runOnJS(settle)(); }),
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
          // Faster, with a real hop off the ground — a spin that stays flat
          // just reads as "rotate," not "excited."
          bodyRotate.value = withSequence(
            withTiming(-24, { duration: 90, easing: EASE_OUT }), // wind-up
            withTiming(340, { duration: 360, easing: Easing.inOut(Easing.cubic) }),
            withSpring(360, SETTLE_SPRING, (finished) => { if (finished) runOnJS(settle)(); }),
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
          // More shakes, bigger swing, faster — a shake that's shy about it
          // isn't funny.
          bodyRotate.value = withSequence(
            withTiming(18, { duration: 60, easing: EASE_OUT }),
            withTiming(-18, { duration: 75, easing: EASE_INOUT }),
            withTiming(15, { duration: 75, easing: EASE_INOUT }),
            withTiming(-12, { duration: 75, easing: EASE_INOUT }),
            withTiming(8, { duration: 75, easing: EASE_INOUT }),
            withSpring(0, SETTLE_SPRING, (finished) => { if (finished) runOnJS(settle)(); }),
          );
        } else if (trick === 'jump') {
          // Real height — the old 36px barely cleared its own shadow.
          bodyScaleY.value = withSequence(
            withTiming(0.76, { duration: 120, easing: EASE_OUT }), // crouch
            withTiming(1.22, { duration: 190, easing: EASE_INOUT }), // launch stretch
            withTiming(0.8, { duration: 220, easing: EASE_INOUT }), // land squash
            withSpring(1, SETTLE_SPRING, (finished) => { if (finished) runOnJS(settle)(); }),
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
            withDelay(260, withSpring(0, SETTLE_SPRING, (finished) => { if (finished) runOnJS(settle)(); })),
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
            withDelay(240, withSpring(1, SETTLE_SPRING, (finished) => { if (finished) runOnJS(settle)(); })),
          );
          bodyScaleX.value = withSequence(
            withTiming(0.8, { duration: 400, easing: Easing.inOut(Easing.cubic) }),
            withDelay(240, withSpring(1, SETTLE_SPRING)),
          );
        } else if (trick === 'dance') {
          // Six beats instead of four, bigger swing, a real hop under each
          // beat so it reads as dancing, not just rocking side to side.
          const beat = (rot: number, duration: number) => withTiming(rot, { duration, easing: EASE_SIN });
          const hop = (y: number, duration: number) => withTiming(y, { duration, easing: EASE_SIN });
          bodyRotate.value = withSequence(
            beat(-20, 170), beat(20, 170), beat(-18, 170), beat(18, 170), beat(-14, 170), beat(14, 170),
            withSpring(0, SETTLE_SPRING, (finished) => { if (finished) runOnJS(settle)(); }),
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
            withSpring(1, SETTLE_SPRING, (finished) => { if (finished) runOnJS(settle)(); }),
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
      },
      sadReact() {
        stopIdleLoops();
        bodyRotate.value = withSequence(
          withTiming(-9, { duration: 90, easing: EASE_OUT }),
          withSpring(0, SETTLE_SPRING),
        );
        bodyY.value = withSequence(
          withTiming(5, { duration: 140, easing: EASE_OUT }),
          withSpring(0, SETTLE_SPRING, (finished) => { if (finished) runOnJS(resumeIdleLoops)(); }),
        );
      },
    }));

    // Squash/stretch breathing: Y grows more than X shrinks — an inverse
    // relationship, not a uniform pulse.
    const innerAnimatedStyle = useAnimatedStyle(() => ({
      transform: [
        { rotate: `${bodySway.value * -4}deg` },
        { scaleX: 1 - breathe.value * 0.035 },
        { scaleY: 1 + breathe.value * 0.07 },
      ],
    }));
    const outerAnimatedStyle = useAnimatedStyle(() => ({
      transform: [
        { translateX: bodyX.value },
        { translateY: bodyY.value },
        { rotate: `${bodyRotate.value}deg` },
        { scaleX: bodyScaleX.value },
        { scaleY: bodyScaleY.value },
      ],
    }));
    // SVG <G transform> takes a transform-list string, not an RN transform
    // array — build the raw -1..1 wag value straight into that string.
    const tailAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${tailWag.value * 18} 34 140)`,
    }));
    // Eyes scale around their own center — a transform, so it stays off the
    // JS thread, unlike animating the ellipse's ry directly.
    const eyeAnimatedPropsL = useAnimatedProps(() => ({
      transform: `translate(62 58) scale(1 ${eyeOpenL.value}) translate(-62 -58)`,
    }));
    const eyeAnimatedPropsR = useAnimatedProps(() => ({
      transform: `translate(98 58) scale(1 ${eyeOpenR.value}) translate(-98 -58)`,
    }));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: mouthSleepy.value }));
    // Showcase-trick flourish: opacity-only flash so it reads as a burst of
    // light around the fox rather than a shape that visibly pops in size.
    const sparkleAnimatedProps = useAnimatedProps(() => ({ opacity: sparkleBurst.value }));

    return (
      <Animated.View style={outerAnimatedStyle}>
        <Animated.View style={innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail — a single tapered path (thick base near the body,
                sweeping up to a rounded point), not two overlapping
                ellipses — those read as two touching circles, not one
                tail. Cream tip is a small shape nested at the actual point
                instead of a second same-size blob. */}
            <AnimatedG animatedProps={tailAnimatedProps}>
              <Path d="M45 170 Q52 146 40 120 Q33 98 16 96 Q0 98 4 122 Q6 149 20 169 Q30 179 45 170 Z" fill={furFox} />
              <Ellipse cx={17} cy={107} rx={7} ry={11} fill={patch} />
            </AnimatedG>

            {/* body */}
            <Ellipse cx={80} cy={128} rx={42} ry={38} fill={furFox} />
            <Ellipse cx={80} cy={140} rx={19} ry={21} fill={patch} />

            {/* paws — no separate leg shaft. The fox is sitting with a
                round body, so real anatomy would have the legs mostly
                tucked out of sight under the belly anyway; a thin shaft
                bridging body to paw rendered as a stray line at this
                size, not a leg. Paws alone, overlapping up into the
                body's bottom edge so they read as peeking out from
                underneath rather than floating. */}
            <Path d="M56 160 Q67 161 67 169 Q67 177 56 177 Q45 177 45 169 Q45 161 56 160 Z" fill={sock} />
            <Path d="M104 160 Q115 161 115 169 Q115 177 104 177 Q93 177 93 169 Q93 161 104 160 Z" fill={sock} />

            {/* head — a tapered wedge, not a circle. Straight lines for the
                jaw (right into the nose point) read as an unambiguous
                point rather than a guess at how round a bezier will look.
                Ears unchanged; they already sat correctly at the
                brow-width this still matches at the top. */}
            <G>
              <Path d="M36 46 Q28 16 53 29 Q61 38 56 61 Z" fill={furDeep} />
              <Path d="M124 46 Q132 16 107 29 Q99 38 104 61 Z" fill={furDeep} />
              <Path d="M80 26 Q120 30 122 58 L80 108 L38 58 Q40 30 80 26 Z" fill={furFox} />

              {/* muzzle — a modest chin/lower-snout area, not most of the
                  face. */}
              <Path d="M64 80 Q80 75 96 80 Q94 92 87 100 Q80 106 80 106 Q80 106 73 100 Q66 92 64 80 Z" fill={patch} />

              {/* eyes (native-driver blink via scale, not ry). A catchlight
                  is the one thing missing for personality — a flat solid
                  pupil reads as dead no matter how good the rest of the
                  face is. */}
              <AnimatedG animatedProps={eyeAnimatedPropsL}>
                <Ellipse cx={62} cy={58} rx={6} ry={7} fill={ink} />
                <Circle cx={60} cy={56} r={1.3} fill="#FFFFFF" />
              </AnimatedG>
              <AnimatedG animatedProps={eyeAnimatedPropsR}>
                <Ellipse cx={98} cy={58} rx={6} ry={7} fill={ink} />
                <Circle cx={96} cy={56} r={1.3} fill="#FFFFFF" />
              </AnimatedG>

              {/* blush — a deeper rose tone rather than bright pink, since
                  it sits on rust-orange fur, not white/cream */}
              <Ellipse cx={53} cy={80} rx={7} ry={4} fill="#D6486B" opacity={0.35} />
              <Ellipse cx={107} cy={80} rx={7} ry={4} fill="#D6486B" opacity={0.35} />

              {/* nose — on the muzzle */}
              <Ellipse cx={80} cy={88} rx={5} ry={3.5} fill={ink} />

              {/* mouth — four fixed shapes, cross-faded by opacity rather
                  than swapped, since path data itself can't be animated */}
              <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
              <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
              <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
              <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />
            </G>

            {/* showcase-trick sparkle burst — hidden (opacity 0) outside of
                jump/backflip/spin/pounce, flashed on at their peak moment */}
            <AnimatedG animatedProps={sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(24 44)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(138 52) scale(0.75)" fill="#FFFFFF" />
              <Path d={SPARKLE_PATH} transform="translate(18 118) scale(0.6)" fill="#FFFFFF" />
              <Path d={SPARKLE_PATH} transform="translate(142 122) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 12) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
