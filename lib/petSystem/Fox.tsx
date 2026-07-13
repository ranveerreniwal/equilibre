// ============================================================================
// lib/petSystem/Fox.tsx — the Fox companion: a real body (not just a head),
// idle breathing + blinking, mood-driven expression, and a small trick
// catalogue. Built on React Native's built-in Animated API (no Reanimated
// installed in this project) — every part (body, head, ears, tail, eyes) is
// its own Animated.createAnimatedComponent(...) SVG element driven by its
// own Animated.Value, so parts can move independently of each other.
//
// Motion-quality pass: every channel here is either spring-physics or a
// proper eased curve — nothing moves at constant (linear) speed, blinking
// is transform-based (native driver, not a JS-thread ry animation), and
// breathing does genuine squash/stretch (inverse X/Y) rather than uniform
// scale. See git history for the pre-pass version if useful context.
//
// This is intentionally NOT yet generalized into a shared multi-animal
// "trick controller" — that abstraction should be designed from what's
// actually common across two or more real animals, not guessed in advance.
// Once a second animal exists (build step 6) the truly shared pieces here
// (the trick timing curves, the blink/breathe loop shape) get extracted.
// ============================================================================

import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';

const AnimatedG = Animated.createAnimatedComponent(G);

export type FoxTrick = 'jump' | 'spin' | 'wiggle' | 'dance';
export const FOX_TRICKS: FoxTrick[] = ['jump', 'spin', 'wiggle', 'dance'];

export interface FoxHandle {
  playTrick: (trick: FoxTrick) => void;
  sadReact: () => void;
}

const EYE_OPEN = 1;
const EYE_CLOSED = 0.05;
const EYE_HALF = 0.45; // sleepy/sad "droopy" resting state, not a blink

// A loose, springy oscillation used for wiggle/sadReact — displace instantly,
// then let physics (not hand-timed steps) pull it back through a few natural
// overshoots. This is what point-of-reference "shake" motion actually is.
function springBack(value: Animated.Value, from: number, friction: number, tension: number, onDone?: () => void) {
  value.setValue(from);
  Animated.spring(value, { toValue: 0, friction, tension, useNativeDriver: true }).start(onDone);
}

export const Fox = forwardRef<FoxHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Fox({ mood, sad = false, size = 170 }, ref) {
    // Fixed, not theme-derived: the fox is a mascot illustration, not app
    // chrome — it sits on a Card whose background already adapts, so it
    // only needs to read clearly against either card color, not invert
    // itself. A warm cream patch + fixed dark ink both do that reliably
    // against the medium-bright fur in both themes.
    const furFox = '#FF9EC1';
    const furDeep = '#FF5C93';
    const patch = '#FFF6FA';
    const sock = '#5C2E3D';
    const ink = '#3A1420';

    // ---- idle: breathe + blink (the two required idle behaviors) ----------
    const breathe = useRef(new Animated.Value(0)).current;
    const eyeOpenL = useRef(new Animated.Value(EYE_OPEN)).current;
    const eyeOpenR = useRef(new Animated.Value(EYE_OPEN)).current;
    const tailWag = useRef(new Animated.Value(0)).current;
    const bodySway = useRef(new Animated.Value(0)).current; // sleepy-only slow lean

    // ---- trick / reaction channels -----------------------------------------
    const bodyY = useRef(new Animated.Value(0)).current;
    const bodyRotate = useRef(new Animated.Value(0)).current;
    const bodyScaleX = useRef(new Animated.Value(1)).current;
    const bodyScaleY = useRef(new Animated.Value(1)).current;

    const breatheLoopRef = useRef<Animated.CompositeAnimation | null>(null);
    const swayLoopRef = useRef<Animated.CompositeAnimation | null>(null);
    const tailLoopRef = useRef<Animated.CompositeAnimation | null>(null);
    const blinkTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const mountedRef = useRef(true);
    useEffect(() => () => { mountedRef.current = false; }, []);

    // Breathing: real squash/stretch (Y grows more than X shrinks), a little
    // faster/deeper when happy — this is what makes idle read as "alive"
    // rather than a size pulse.
    useEffect(() => {
      breatheLoopRef.current?.stop();
      breathe.setValue(0);
      const duration = mood === 'happy' ? 1000 : mood === 'content' ? 1300 : 1700;
      breatheLoopRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(breathe, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(breathe, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      );
      breatheLoopRef.current.start();
      return () => breatheLoopRef.current?.stop();
    }, [mood]);

    // Blinking: organic random-ish timing, not a fixed loop. Driven through a
    // scaleY transform (native driver) rather than animating the eye's own
    // ry (a JS-thread-only shape prop). Sleepy/sad rest with half-closed
    // eyes between blinks instead of fully open.
    useEffect(() => {
      const restVal = sad || mood === 'sleepy' ? EYE_HALF : EYE_OPEN;
      eyeOpenL.setValue(restVal);
      eyeOpenR.setValue(restVal);

      function scheduleBlink() {
        const delay = 2400 + Math.random() * 3200;
        blinkTimeoutRef.current = setTimeout(() => {
          if (!mountedRef.current) return;
          Animated.sequence([
            Animated.parallel([
              Animated.timing(eyeOpenL, { toValue: EYE_CLOSED, duration: 80, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(eyeOpenR, { toValue: EYE_CLOSED, duration: 80, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(eyeOpenL, { toValue: restVal, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(eyeOpenR, { toValue: restVal, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            ]),
          ]).start(() => scheduleBlink());
        }, delay);
      }
      scheduleBlink();
      return () => { if (blinkTimeoutRef.current) clearTimeout(blinkTimeoutRef.current); };
    }, [mood, sad]);

    // Tail: gentle wag when content/happy, still when sleepy or sad.
    useEffect(() => {
      tailLoopRef.current?.stop();
      tailWag.setValue(0);
      if (!sad && mood !== 'sleepy') {
        const duration = mood === 'happy' ? 420 : 650;
        tailLoopRef.current = Animated.loop(
          Animated.sequence([
            Animated.timing(tailWag, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(tailWag, { toValue: -1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        tailLoopRef.current.start();
      }
      return () => tailLoopRef.current?.stop();
    }, [mood, sad]);

    // Sleepy droop: slow whole-body lean, only when sleepy and not mid-trick.
    useEffect(() => {
      swayLoopRef.current?.stop();
      bodySway.setValue(0);
      if (mood === 'sleepy' && !sad) {
        swayLoopRef.current = Animated.loop(
          Animated.sequence([
            Animated.timing(bodySway, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(bodySway, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        swayLoopRef.current.start();
      }
      return () => swayLoopRef.current?.stop();
    }, [mood, sad]);

    function stopIdleLoops() {
      breatheLoopRef.current?.stop();
      tailLoopRef.current?.stop();
      swayLoopRef.current?.stop();
    }
    function resumeIdleLoops() {
      breatheLoopRef.current?.start();
      if (!sad && mood !== 'sleepy') tailLoopRef.current?.start();
      if (mood === 'sleepy' && !sad) swayLoopRef.current?.start();
    }

    useImperativeHandle(ref, () => ({
      playTrick(trick: FoxTrick) {
        stopIdleLoops();
        const ease = Easing.inOut(Easing.quad);
        const settle = () => {
          bodyY.setValue(0);
          bodyRotate.setValue(0);
          bodyScaleX.setValue(1);
          bodyScaleY.setValue(1);
          resumeIdleLoops();
        };

        if (trick === 'jump') {
          Animated.sequence([
            // anticipation: crouch
            Animated.parallel([
              Animated.timing(bodyScaleY, { toValue: 0.82, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 1.14, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            ]),
            // launch: stretch
            Animated.parallel([
              Animated.timing(bodyY, { toValue: -36, duration: 210, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 1.12, duration: 210, easing: ease, useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 0.9, duration: 210, easing: ease, useNativeDriver: true }),
            ]),
            // land: squash
            Animated.parallel([
              Animated.timing(bodyY, { toValue: 0, duration: 240, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 0.88, duration: 240, easing: ease, useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 1.1, duration: 240, easing: ease, useNativeDriver: true }),
            ]),
          ]).start(() => {
            // follow-through: spring settle with a little natural overshoot
            Animated.parallel([
              Animated.spring(bodyScaleY, { toValue: 1, friction: 4, tension: 60, useNativeDriver: true }),
              Animated.spring(bodyScaleX, { toValue: 1, friction: 4, tension: 60, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'spin') {
          Animated.sequence([
            // anticipation: small counter-rotation wind-up
            Animated.timing(bodyRotate, { toValue: -16, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.parallel([
              Animated.timing(bodyRotate, { toValue: 344, duration: 480, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
              Animated.sequence([
                Animated.timing(bodyY, { toValue: -14, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }),
                Animated.timing(bodyY, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              ]),
            ]),
          ]).start(() => {
            // follow-through: spring the last few degrees home
            Animated.spring(bodyRotate, { toValue: 360, friction: 5, tension: 50, useNativeDriver: true }).start(settle);
          });
        } else if (trick === 'wiggle') {
          springBack(bodyRotate, -16, 3, 42, settle);
        } else if (trick === 'dance') {
          const beat = (rot: number, y: number, duration: number) => Animated.parallel([
            Animated.timing(bodyRotate, { toValue: rot, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(bodyY, { toValue: y, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]);
          Animated.sequence([
            beat(-13, -9, 200), beat(13, 0, 200), beat(-11, -9, 200), beat(11, 0, 200),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyRotate, { toValue: 0, friction: 5, tension: 55, useNativeDriver: true }),
              Animated.spring(bodyY, { toValue: 0, friction: 5, tension: 55, useNativeDriver: true }),
            ]).start(settle);
          });
        }
      },
      sadReact() {
        stopIdleLoops();
        springBack(bodyRotate, -9, 4.5, 70);
        Animated.sequence([
          Animated.timing(bodyY, { toValue: 5, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.spring(bodyY, { toValue: 0, friction: 5, tension: 55, useNativeDriver: true }),
        ]).start(resumeIdleLoops);
      },
    }));

    // Squash/stretch breathing: Y grows more than X shrinks — an inverse
    // relationship, not a uniform pulse.
    const breatheScaleY = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.045] });
    const breatheScaleX = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 0.985] });
    const swayRotate = bodySway.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] });
    // SVG <G transform> takes a transform-list string, not an RN transform
    // array — interpolate the raw -1..1 wag value straight to that string.
    const tailTransform = tailWag.interpolate({ inputRange: [-1, 1], outputRange: ['rotate(-18 34 140)', 'rotate(18 34 140)'] });
    // Eyes scale around their own center — a transform, so it can run on the
    // native driver, unlike animating the ellipse's ry directly.
    const eyeTransformL = eyeOpenL.interpolate({ inputRange: [0, 1], outputRange: ['translate(64 62) scale(1 0) translate(-64 -62)', 'translate(64 62) scale(1 1) translate(-64 -62)'] });
    const eyeTransformR = eyeOpenR.interpolate({ inputRange: [0, 1], outputRange: ['translate(96 62) scale(1 0) translate(-96 -62)', 'translate(96 62) scale(1 1) translate(-96 -62)'] });

    const mouthPath = sad
      ? 'M64 100 Q80 92 96 100'
      : mood === 'happy'
        ? 'M62 92 Q80 110 98 92'
        : mood === 'content'
          ? 'M66 96 Q80 104 94 96'
          : 'M66 98 L94 98';

    return (
      <Animated.View
        style={{
          transform: [
            { translateY: bodyY },
            { rotate: bodyRotate.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }) },
            { scaleX: bodyScaleX },
            { scaleY: bodyScaleY },
          ],
        }}
      >
        <Animated.View style={{ transform: [{ rotate: swayRotate }, { scaleX: breatheScaleX }, { scaleY: breatheScaleY }] }}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail — anchored at the back of the body, wags independently.
                Two shapes, not three: one fur mass + one cream tip, tucked
                low enough that the head/body draw order in front of it
                never swallows more than a sliver. */}
            <AnimatedG transform={tailTransform}>
              <Ellipse cx={30} cy={140} rx={19} ry={32} fill={furFox} />
              <Ellipse cx={16} cy={116} rx={9} ry={16} fill={patch} />
            </AnimatedG>

            {/* body */}
            <Ellipse cx={80} cy={128} rx={42} ry={38} fill={furFox} />
            <Ellipse cx={80} cy={140} rx={19} ry={21} fill={patch} />
            {/* feet */}
            <Ellipse cx={56} cy={168} rx={10} ry={7} fill={sock} />
            <Ellipse cx={104} cy={168} rx={10} ry={7} fill={sock} />

            {/* head */}
            <G>
              <Path d="M38 44 Q34 30 48 34 Q58 40 56 62 Z" fill={furDeep} />
              <Path d="M122 44 Q126 30 112 34 Q102 40 104 62 Z" fill={furDeep} />
              <Circle cx={80} cy={68} r={38} fill={furFox} />
              <Ellipse cx={80} cy={90} rx={22} ry={16} fill={patch} />

              {/* eyes (native-driver blink via scale, not ry) */}
              <AnimatedG transform={eyeTransformL}>
                <Ellipse cx={64} cy={62} rx={6} ry={7} fill={ink} />
              </AnimatedG>
              <AnimatedG transform={eyeTransformR}>
                <Ellipse cx={96} cy={62} rx={6} ry={7} fill={ink} />
              </AnimatedG>

              {/* nose */}
              <Ellipse cx={80} cy={82} rx={5} ry={3.5} fill={ink} />

              {/* mouth */}
              <Path d={mouthPath} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" />
            </G>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
);
