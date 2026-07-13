// ============================================================================
// lib/petSystem/Fox.tsx — the Fox companion: a real body (not just a head),
// idle breathing + blinking, mood-driven expression, and a small trick
// catalogue. Built on React Native's built-in Animated API (no Reanimated
// installed in this project) — every part (body, head, ears, tail, eyes) is
// its own Animated.createAnimatedComponent(...) SVG element driven by its
// own Animated.Value, so parts can move independently of each other.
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
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);

export type FoxTrick = 'jump' | 'spin' | 'wiggle' | 'dance';
export const FOX_TRICKS: FoxTrick[] = ['jump', 'spin', 'wiggle', 'dance'];

export interface FoxHandle {
  playTrick: (trick: FoxTrick) => void;
  sadReact: () => void;
}

const EYE_OPEN_RY = 7;
const EYE_CLOSED_RY = 0.6;
const EYE_HALF_RY = 3.4; // sleepy/sad "droopy" resting state, not a blink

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
    const eyeRyL = useRef(new Animated.Value(EYE_OPEN_RY)).current;
    const eyeRyR = useRef(new Animated.Value(EYE_OPEN_RY)).current;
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

    // Breathing: continuous subtle scale pulse, a little faster/deeper when happy.
    useEffect(() => {
      breatheLoopRef.current?.stop();
      breathe.setValue(0);
      const duration = mood === 'happy' ? 1000 : mood === 'content' ? 1300 : 1700;
      breatheLoopRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(breathe, { toValue: 1, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          Animated.timing(breathe, { toValue: 0, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        ]),
      );
      breatheLoopRef.current.start();
      return () => breatheLoopRef.current?.stop();
    }, [mood]);

    // Blinking: organic random-ish timing, not a fixed loop. Sleepy/sad rest
    // with half-closed eyes between blinks instead of fully open.
    useEffect(() => {
      const restRy = sad || mood === 'sleepy' ? EYE_HALF_RY : EYE_OPEN_RY;
      eyeRyL.setValue(restRy);
      eyeRyR.setValue(restRy);

      function scheduleBlink() {
        const delay = 2400 + Math.random() * 3200;
        blinkTimeoutRef.current = setTimeout(() => {
          if (!mountedRef.current) return;
          Animated.sequence([
            Animated.parallel([
              Animated.timing(eyeRyL, { toValue: EYE_CLOSED_RY, duration: 90, useNativeDriver: false }),
              Animated.timing(eyeRyR, { toValue: EYE_CLOSED_RY, duration: 90, useNativeDriver: false }),
            ]),
            Animated.parallel([
              Animated.timing(eyeRyL, { toValue: restRy, duration: 110, useNativeDriver: false }),
              Animated.timing(eyeRyR, { toValue: restRy, duration: 110, useNativeDriver: false }),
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
            Animated.timing(tailWag, { toValue: 1, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            Animated.timing(tailWag, { toValue: -1, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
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
            Animated.timing(bodySway, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            Animated.timing(bodySway, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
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
            Animated.parallel([
              Animated.timing(bodyScaleY, { toValue: 0.84, duration: 120, easing: ease, useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 1.12, duration: 120, easing: ease, useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyY, { toValue: -34, duration: 190, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 1.1, duration: 190, easing: ease, useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 0.92, duration: 190, easing: ease, useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyY, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 0.9, duration: 220, easing: ease, useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 1.08, duration: 220, easing: ease, useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyScaleY, { toValue: 1, duration: 160, easing: ease, useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 1, duration: 160, easing: ease, useNativeDriver: true }),
            ]),
          ]).start(settle);
        } else if (trick === 'spin') {
          Animated.parallel([
            Animated.timing(bodyRotate, { toValue: 360, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
            Animated.sequence([
              Animated.timing(bodyY, { toValue: -12, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyY, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            ]),
          ]).start(settle);
        } else if (trick === 'wiggle') {
          Animated.sequence([
            Animated.timing(bodyRotate, { toValue: -10, duration: 90, easing: Easing.linear, useNativeDriver: true }),
            Animated.timing(bodyRotate, { toValue: 10, duration: 100, easing: Easing.linear, useNativeDriver: true }),
            Animated.timing(bodyRotate, { toValue: -8, duration: 100, easing: Easing.linear, useNativeDriver: true }),
            Animated.timing(bodyRotate, { toValue: 8, duration: 100, easing: Easing.linear, useNativeDriver: true }),
            Animated.timing(bodyRotate, { toValue: 0, duration: 120, easing: Easing.linear, useNativeDriver: true }),
          ]).start(settle);
        } else if (trick === 'dance') {
          const beat = (rot: number, y: number) => Animated.parallel([
            Animated.timing(bodyRotate, { toValue: rot, duration: 220, easing: ease, useNativeDriver: true }),
            Animated.timing(bodyY, { toValue: y, duration: 220, easing: ease, useNativeDriver: true }),
          ]);
          Animated.sequence([beat(-12, -8), beat(12, 0), beat(-10, -8), beat(10, 0), beat(0, 0)]).start(settle);
        }
      },
      sadReact() {
        stopIdleLoops();
        Animated.sequence([
          Animated.timing(bodyRotate, { toValue: -6, duration: 110, easing: Easing.linear, useNativeDriver: true }),
          Animated.timing(bodyRotate, { toValue: 4, duration: 110, easing: Easing.linear, useNativeDriver: true }),
          Animated.timing(bodyRotate, { toValue: -3, duration: 100, easing: Easing.linear, useNativeDriver: true }),
          Animated.parallel([
            Animated.timing(bodyRotate, { toValue: 0, duration: 140, easing: Easing.linear, useNativeDriver: true }),
            Animated.timing(bodyY, { toValue: 5, duration: 140, easing: Easing.linear, useNativeDriver: true }),
          ]),
        ]).start(() => {
          bodyY.setValue(0);
          bodyRotate.setValue(0);
          resumeIdleLoops();
        });
      },
    }));

    const breatheScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });
    const swayRotate = bodySway.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] });
    // SVG <G transform> takes a transform-list string, not an RN transform
    // array — interpolate the raw -1..1 wag value straight to that string.
    const tailTransform = tailWag.interpolate({ inputRange: [-1, 1], outputRange: ['rotate(-18 34 140)', 'rotate(18 34 140)'] });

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
            { scale: breatheScale },
            { scaleX: bodyScaleX },
            { scaleY: bodyScaleY },
          ],
        }}
      >
        <Animated.View style={{ transform: [{ rotate: swayRotate }] }}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail — anchored at the back of the body, wags independently.
                Stays below the head's bottom edge (y=106) so the head/body
                draw order in front of it never swallows more than a sliver. */}
            <AnimatedG transform={tailTransform}>
              <Ellipse cx={46} cy={150} rx={15} ry={20} fill={furFox} />
              <Ellipse cx={22} cy={144} rx={18} ry={30} fill={furFox} />
              <Ellipse cx={13} cy={120} rx={9} ry={16} fill={patch} />
            </AnimatedG>

            {/* body */}
            <Ellipse cx={80} cy={128} rx={42} ry={38} fill={furFox} />
            <Ellipse cx={80} cy={140} rx={19} ry={21} fill={patch} />
            {/* feet */}
            <Ellipse cx={56} cy={168} rx={10} ry={7} fill={sock} />
            <Ellipse cx={104} cy={168} rx={10} ry={7} fill={sock} />

            {/* head */}
            <G>
              <Path d="M40 40 L56 72 L28 66 Z" fill={furDeep} />
              <Path d="M120 40 L104 72 L132 66 Z" fill={furDeep} />
              <Circle cx={80} cy={68} r={38} fill={furFox} />
              <Ellipse cx={80} cy={90} rx={22} ry={16} fill={patch} />

              {/* eyes (independent blink) */}
              <AnimatedEllipse cx={64} cy={62} rx={6} ry={eyeRyL} fill={ink} />
              <AnimatedEllipse cx={96} cy={62} rx={6} ry={eyeRyR} fill={ink} />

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
