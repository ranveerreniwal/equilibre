// ============================================================================
// lib/petSystem/Fox.tsx — the Fox companion: a real body (not just a head),
// idle breathing + blinking, mood-driven expression, and a small trick
// catalogue. Built on React Native's built-in Animated API (no Reanimated
// installed in this project) — every part (body, head, ears, tail, eyes) is
// its own Animated.createAnimatedComponent(...) SVG element driven by its
// own Animated.Value, so parts can move independently of each other.
//
// Motion-quality pass 2: the first pass (see git history) put easing/spring
// on every channel but still had two real problems — (a) idle channels
// hard-`setValue()`-reset whenever mood changed, causing a visible jump-cut
// mid-breath/mid-wag instead of an eased cross-fade, and (b) wiggle/sadReact
// teleported straight to their displaced rotation with no wind-up before the
// spring pulled them back. Both are fixed below: mood changes now ease the
// current value down before the new loop starts, and springBack() eases
// into the displacement first. Squash/stretch on breathing is also more
// pronounced now — the old range (1.0-1.045) barely read as motion.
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
import { Animated, Easing } from 'react-native';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

// Fixed per-expression mouth shapes — cross-faded via opacity (below) rather
// than swapping `d` directly, since SVG path data can't be interpolated by
// RN's Animated system. This was the one real "snap between mood states"
// bug: a plain non-animated <Path> instantly swapping its `d` string.
// Shifted -4 to sit just below the nose at its current position (cy=88) on
// the straight-jaw wedge head — see the head <G> below.
const MOUTH_PATHS = {
  sad: 'M64 106 Q80 98 96 106',
  happy: 'M62 98 Q80 116 98 98',
  content: 'M66 102 Q80 110 94 102',
  sleepy: 'M66 104 L94 104',
} as const;
type Expression = keyof typeof MOUTH_PATHS;

// Tuned once, used everywhere a trick settles back to rest — was a scatter
// of ad-hoc friction 3-5 values (RN's own default is friction 7 / tension
// 40), loose enough to read as jittery rather than a confident settle.
// Kept as one shared pair rather than per-trick tuning, both for
// consistency and because "which trick needs a different settle feel" is a
// question to answer from watching real playback, not guessed in advance.
const SETTLE_FRICTION = 7;
const SETTLE_TENSION = 60;

export type FoxTrick =
  | 'jump' | 'spin' | 'wiggle' | 'dance'
  | 'bounce' | 'shake' | 'nod' | 'peek' | 'stretch' | 'twirl' | 'wobble'
  | 'bow' | 'shimmy' | 'pounce' | 'backflip' | 'heartbeat' | 'figureEight'
  | 'victoryHop' | 'spiral';
export const FOX_TRICKS: FoxTrick[] = [
  'jump', 'spin', 'wiggle', 'dance',
  'bounce', 'shake', 'nod', 'peek', 'stretch', 'twirl', 'wobble',
  'bow', 'shimmy', 'pounce', 'backflip', 'heartbeat', 'figureEight',
  'victoryHop', 'spiral',
];

export interface FoxHandle {
  playTrick: (trick: FoxTrick) => void;
  sadReact: () => void;
}

const EYE_OPEN = 1;
const EYE_CLOSED = 0.05;
const EYE_HALF = 0.45; // sleepy/sad "droopy" resting state, not a blink

// Quick eased wind-up into the displaced position, THEN let spring physics
// pull it back through a few natural overshoots — the wind-up is what makes
// this read as anticipation rather than a teleport-and-recoil.
function springBack(value: Animated.Value, from: number, friction: number, tension: number, onDone?: () => void) {
  Animated.sequence([
    Animated.timing(value, { toValue: from, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    Animated.spring(value, { toValue: 0, friction, tension, useNativeDriver: true }),
  ]).start(onDone);
}

export const Fox = forwardRef<FoxHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Fox({ mood, sad = false, size = 170 }, ref) {
    const furFox = '#E8703A';  // rust-orange body/head
    const furDeep = '#B84A1E'; // deeper rust — ear backs
    const patch = '#FFF8EE';   // cream face/chest/belly
    const sock = '#241812';    // near-black legs
    const ink = '#2A1005';     // eyes/nose/mouth

    // ---- idle: breathe + blink (the two required idle behaviors) ----------
    const breathe = useRef(new Animated.Value(0)).current;
    const eyeOpenL = useRef(new Animated.Value(EYE_OPEN)).current;
    const eyeOpenR = useRef(new Animated.Value(EYE_OPEN)).current;
    const tailWag = useRef(new Animated.Value(0)).current;
    const bodySway = useRef(new Animated.Value(0)).current; // sleepy-only slow lean

    // ---- mouth: cross-faded expression, not a swapped `d` string -----------
    const initialExpression: Expression = sad ? 'sad' : mood;
    const mouthSad = useRef(new Animated.Value(initialExpression === 'sad' ? 1 : 0)).current;
    const mouthHappy = useRef(new Animated.Value(initialExpression === 'happy' ? 1 : 0)).current;
    const mouthContent = useRef(new Animated.Value(initialExpression === 'content' ? 1 : 0)).current;
    const mouthSleepy = useRef(new Animated.Value(initialExpression === 'sleepy' ? 1 : 0)).current;

    // ---- trick / reaction channels -----------------------------------------
    const bodyX = useRef(new Animated.Value(0)).current;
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
    // faster/deeper when happy. On a mood change, ease the current value down
    // to 0 first instead of snapping — the loop restarts from a value the eye
    // never sees jump.
    useEffect(() => {
      breatheLoopRef.current?.stop();
      const duration = mood === 'happy' ? 900 : mood === 'content' ? 1200 : 1600;
      const settleThenLoop = Animated.timing(breathe, { toValue: 0, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true });
      settleThenLoop.start(() => {
        breatheLoopRef.current = Animated.loop(
          Animated.sequence([
            Animated.timing(breathe, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(breathe, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        breatheLoopRef.current.start();
      });
      return () => { settleThenLoop.stop(); breatheLoopRef.current?.stop(); };
    }, [mood]);

    // Blinking: organic random-ish timing, not a fixed loop. Driven through a
    // scaleY transform (native driver) rather than animating the eye's own
    // ry (a JS-thread-only shape prop). The resting openness itself eases
    // across a mood change (e.g. open -> half for sleepy) instead of
    // snapping — only the blink itself is a fast, deliberate snap-shut.
    useEffect(() => {
      const restVal = sad || mood === 'sleepy' ? EYE_HALF : EYE_OPEN;
      Animated.parallel([
        Animated.timing(eyeOpenL, { toValue: restVal, duration: 240, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(eyeOpenR, { toValue: restVal, duration: 240, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]).start();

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

    // Tail: gentle wag when content/happy, still when sleepy or sad. Eases to
    // rest before (re)starting the loop, same reasoning as breathing above.
    useEffect(() => {
      tailLoopRef.current?.stop();
      const shouldWag = !sad && mood !== 'sleepy';
      const settle = Animated.timing(tailWag, { toValue: 0, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true });
      settle.start(() => {
        if (!shouldWag) return;
        const duration = mood === 'happy' ? 420 : 650;
        tailLoopRef.current = Animated.loop(
          Animated.sequence([
            Animated.timing(tailWag, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(tailWag, { toValue: -1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        tailLoopRef.current.start();
      });
      return () => { settle.stop(); tailLoopRef.current?.stop(); };
    }, [mood, sad]);

    // Mouth: cross-fade to the new expression rather than swapping `d` —
    // all four channels animate every time, so the outgoing shape fades out
    // while the incoming one fades in simultaneously, not sequentially.
    useEffect(() => {
      const expr: Expression = sad ? 'sad' : mood;
      const duration = 260;
      const easing = Easing.inOut(Easing.quad);
      Animated.parallel([
        Animated.timing(mouthSad, { toValue: expr === 'sad' ? 1 : 0, duration, easing, useNativeDriver: true }),
        Animated.timing(mouthHappy, { toValue: expr === 'happy' ? 1 : 0, duration, easing, useNativeDriver: true }),
        Animated.timing(mouthContent, { toValue: expr === 'content' ? 1 : 0, duration, easing, useNativeDriver: true }),
        Animated.timing(mouthSleepy, { toValue: expr === 'sleepy' ? 1 : 0, duration, easing, useNativeDriver: true }),
      ]).start();
    }, [mood, sad]);

    // Sleepy droop: slow whole-body lean, only when sleepy and not mid-trick.
    useEffect(() => {
      swayLoopRef.current?.stop();
      const shouldSway = mood === 'sleepy' && !sad;
      const settle = Animated.timing(bodySway, { toValue: 0, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true });
      settle.start(() => {
        if (!shouldSway) return;
        swayLoopRef.current = Animated.loop(
          Animated.sequence([
            Animated.timing(bodySway, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(bodySway, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        swayLoopRef.current.start();
      });
      return () => { settle.stop(); swayLoopRef.current?.stop(); };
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
          bodyX.setValue(0);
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
              Animated.spring(bodyScaleY, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyScaleX, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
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
            Animated.spring(bodyRotate, { toValue: 360, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }).start(settle);
          });
        } else if (trick === 'wiggle') {
          springBack(bodyRotate, -16, SETTLE_FRICTION, SETTLE_TENSION, settle);
        } else if (trick === 'dance') {
          const beat = (rot: number, y: number, duration: number) => Animated.parallel([
            Animated.timing(bodyRotate, { toValue: rot, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(bodyY, { toValue: y, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]);
          Animated.sequence([
            beat(-13, -9, 200), beat(13, 0, 200), beat(-11, -9, 200), beat(11, 0, 200),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyRotate, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyY, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'bounce') {
          const hop = (height: number, dur: number) => Animated.sequence([
            Animated.parallel([
              Animated.timing(bodyY, { toValue: -height, duration: dur * 0.45, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 1.08, duration: dur * 0.45, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyY, { toValue: 0, duration: dur * 0.55, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 0.94, duration: dur * 0.55, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            ]),
          ]);
          Animated.sequence([
            Animated.timing(bodyScaleY, { toValue: 0.85, duration: 100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            hop(30, 260), hop(20, 220), hop(12, 190),
          ]).start(() => {
            Animated.spring(bodyScaleY, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }).start(settle);
          });
        } else if (trick === 'shake') {
          Animated.sequence([
            Animated.timing(bodyRotate, { toValue: 10, duration: 70, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.timing(bodyRotate, { toValue: -10, duration: 90, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            Animated.timing(bodyRotate, { toValue: 8, duration: 90, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            Animated.timing(bodyRotate, { toValue: -6, duration: 90, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          ]).start(() => {
            Animated.spring(bodyRotate, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }).start(settle);
          });
        } else if (trick === 'nod') {
          const dip = (dur: number) => Animated.sequence([
            Animated.timing(bodyY, { toValue: 10, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(bodyY, { toValue: 0, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]);
          Animated.sequence([dip(180), dip(180)]).start(() => {
            Animated.spring(bodyY, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }).start(settle);
          });
        } else if (trick === 'peek') {
          Animated.sequence([
            Animated.parallel([
              Animated.timing(bodyX, { toValue: -14, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyRotate, { toValue: -8, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.delay(160),
            Animated.parallel([
              Animated.timing(bodyX, { toValue: 14, duration: 360, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyRotate, { toValue: 8, duration: 360, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.delay(160),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyX, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyRotate, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'stretch') {
          Animated.sequence([
            Animated.timing(bodyScaleY, { toValue: 0.9, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.parallel([
              Animated.timing(bodyScaleY, { toValue: 1.22, duration: 380, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 0.86, duration: 380, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
            ]),
            Animated.delay(220),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyScaleY, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyScaleX, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'twirl') {
          Animated.sequence([
            Animated.timing(bodyRotate, { toValue: -14, duration: 100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.parallel([
              Animated.timing(bodyRotate, { toValue: 700, duration: 620, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
              Animated.sequence([
                Animated.timing(bodyY, { toValue: -10, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
                Animated.timing(bodyY, { toValue: 0, duration: 320, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              ]),
            ]),
          ]).start(() => {
            Animated.spring(bodyRotate, { toValue: 720, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }).start(settle);
          });
        } else if (trick === 'wobble') {
          const w = (rot: number, sx: number, dur: number) => Animated.parallel([
            Animated.timing(bodyRotate, { toValue: rot, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(bodyScaleX, { toValue: sx, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]);
          Animated.sequence([
            w(-10, 1.06, 160), w(10, 0.95, 160), w(-7, 1.04, 160), w(7, 0.97, 160),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyRotate, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyScaleX, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'bow') {
          Animated.sequence([
            Animated.parallel([
              Animated.timing(bodyRotate, { toValue: 22, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyY, { toValue: 14, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 0.92, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.delay(240),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyRotate, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyY, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyScaleY, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'shimmy') {
          const pulse = (sx: number, dur: number) => Animated.timing(bodyScaleX, { toValue: sx, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
          Animated.sequence([
            pulse(1.1, 90), pulse(0.92, 90), pulse(1.08, 90), pulse(0.94, 90), pulse(1.05, 90), pulse(0.97, 90),
          ]).start(() => {
            Animated.spring(bodyScaleX, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }).start(settle);
          });
        } else if (trick === 'pounce') {
          Animated.sequence([
            Animated.parallel([
              Animated.timing(bodyScaleY, { toValue: 0.8, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 1.12, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyX, { toValue: 22, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyY, { toValue: -10, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 1.05, duration: 180, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 0.94, duration: 180, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyY, { toValue: 0, duration: 160, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 0.9, duration: 160, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            ]),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyX, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyScaleY, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyScaleX, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'backflip') {
          Animated.sequence([
            Animated.parallel([
              Animated.timing(bodyScaleY, { toValue: 0.78, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 1.16, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyY, { toValue: -54, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyRotate, { toValue: -360, duration: 480, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 1.1, duration: 200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 0.92, duration: 200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyY, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleY, { toValue: 0.85, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 1.12, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            ]),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyScaleY, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyScaleX, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyRotate, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'heartbeat') {
          const thump = (scale: number, dur: number) => Animated.parallel([
            Animated.timing(bodyScaleX, { toValue: scale, duration: dur, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.timing(bodyScaleY, { toValue: scale, duration: dur, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          ]);
          const release = (dur: number) => Animated.parallel([
            Animated.timing(bodyScaleX, { toValue: 1, duration: dur, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            Animated.timing(bodyScaleY, { toValue: 1, duration: dur, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          ]);
          Animated.sequence([
            thump(1.12, 100), release(90), Animated.delay(60), thump(1.16, 110),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyScaleX, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyScaleY, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'figureEight') {
          const seg = (rot: number, x: number, dur: number) => Animated.parallel([
            Animated.timing(bodyRotate, { toValue: rot, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(bodyX, { toValue: x, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]);
          Animated.sequence([
            seg(14, -16, 220), seg(-14, 16, 300), seg(10, -10, 260), seg(0, 0, 220),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyRotate, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyX, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        } else if (trick === 'victoryHop') {
          const hop = (height: number, rot: number, dur: number) => Animated.sequence([
            Animated.parallel([
              Animated.timing(bodyY, { toValue: -height, duration: dur * 0.5, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyRotate, { toValue: rot, duration: dur * 0.5, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyY, { toValue: 0, duration: dur * 0.5, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyRotate, { toValue: 0, duration: dur * 0.5, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            ]),
          ]);
          Animated.sequence([
            hop(16, -8, 220), hop(24, 8, 220), hop(34, 0, 260),
          ]).start(() => {
            Animated.spring(bodyY, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }).start(settle);
          });
        } else if (trick === 'spiral') {
          Animated.sequence([
            Animated.timing(bodyScaleY, { toValue: 0.85, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.parallel([
              Animated.timing(bodyY, { toValue: -40, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyRotate, { toValue: 180, duration: 400, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
              Animated.timing(bodyScaleX, { toValue: 0.88, duration: 260, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(bodyY, { toValue: 0, duration: 280, easing: Easing.in(Easing.quad), useNativeDriver: true }),
              Animated.timing(bodyRotate, { toValue: 360, duration: 280, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
            ]),
          ]).start(() => {
            Animated.parallel([
              Animated.spring(bodyScaleY, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyScaleX, { toValue: 1, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
              Animated.spring(bodyRotate, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
            ]).start(settle);
          });
        }
      },
      sadReact() {
        stopIdleLoops();
        springBack(bodyRotate, -9, SETTLE_FRICTION, SETTLE_TENSION);
        Animated.sequence([
          Animated.timing(bodyY, { toValue: 5, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.spring(bodyY, { toValue: 0, friction: SETTLE_FRICTION, tension: SETTLE_TENSION, useNativeDriver: true }),
        ]).start(resumeIdleLoops);
      },
    }));

    // Squash/stretch breathing: Y grows more than X shrinks — an inverse
    // relationship, not a uniform pulse. Wider range than pass 1 so it
    // actually reads as motion at a glance, not just on close inspection.
    const breatheScaleY = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
    const breatheScaleX = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 0.965] });
    const swayRotate = bodySway.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] });
    // SVG <G transform> takes a transform-list string, not an RN transform
    // array — interpolate the raw -1..1 wag value straight to that string.
    const tailTransform = tailWag.interpolate({ inputRange: [-1, 1], outputRange: ['rotate(-18 34 140)', 'rotate(18 34 140)'] });
    // Eyes scale around their own center — a transform, so it can run on the
    // native driver, unlike animating the ellipse's ry directly.
    const eyeTransformL = eyeOpenL.interpolate({ inputRange: [0, 1], outputRange: ['translate(62 58) scale(1 0) translate(-62 -58)', 'translate(62 58) scale(1 1) translate(-62 -58)'] });
    const eyeTransformR = eyeOpenR.interpolate({ inputRange: [0, 1], outputRange: ['translate(98 58) scale(1 0) translate(-98 -58)', 'translate(98 58) scale(1 1) translate(-98 -58)'] });

    return (
      <Animated.View
        style={{
          transform: [
            { translateX: bodyX },
            { translateY: bodyY },
            { rotate: bodyRotate.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }) },
            { scaleX: bodyScaleX },
            { scaleY: bodyScaleY },
          ],
        }}
      >
        <Animated.View style={{ transform: [{ rotate: swayRotate }, { scaleX: breatheScaleX }, { scaleY: breatheScaleY }] }}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail — a single tapered path (thick base near the body,
                sweeping up to a rounded point), not two overlapping
                ellipses — those read as two touching circles, not one
                tail. Cream tip is a small shape nested at the actual point
                instead of a second same-size blob. */}
            <AnimatedG transform={tailTransform}>
              <Path d="M45 170 Q52 146 40 120 Q33 98 16 96 Q0 98 4 122 Q6 149 20 169 Q30 179 45 170 Z" fill={furFox} />
              <Ellipse cx={17} cy={107} rx={7} ry={11} fill={patch} />
            </AnimatedG>

            {/* body */}
            <Ellipse cx={80} cy={128} rx={42} ry={38} fill={furFox} />
            <Ellipse cx={80} cy={140} rx={19} ry={21} fill={patch} />

            {/* legs — a narrow shaft (thigh to ankle) plus a distinctly
                wider, rounder paw beneath it. A single one-direction taper
                (wide top to narrow bottom, two attempts ago) is still just
                half a real leg — the paw flares back out wider than the
                ankle, which is what actually reads as "a paw resting on
                the ground" rather than a peg. Paw tightened slightly from
                the first shaft+paw pass (was a bit too round/bulbous
                relative to the shaft) and its bottom flattened a touch —
                less balloon, more foot actually planted on the ground. */}
            <Path d="M56 143 Q62 144 61 155 Q60 161 56 162 Q52 161 51 155 Q50 144 56 143 Z" fill={sock} />
            <Path d="M56 160 Q67 161 67 169 Q67 177 56 177 Q45 177 45 169 Q45 161 56 160 Z" fill={sock} />
            <Path d="M104 143 Q110 144 109 155 Q108 161 104 162 Q100 161 99 155 Q98 144 104 143 Z" fill={sock} />
            <Path d="M104 160 Q115 161 115 169 Q115 177 104 177 Q93 177 93 169 Q93 161 104 160 Z" fill={sock} />

            {/* head — a tapered wedge, not a circle. Two earlier attempts
                (a round head + chin patch, then a head wedge built from all
                smooth curves) both still read soft/round or let the white
                patch dominate once actually rendered — curve math is hard
                to eyeball correctly by hand. This version uses straight
                lines for the jaw (right into the nose point) instead of
                more curves, which reads as an unambiguous point rather
                than a guess at how round a bezier will look. Ears
                unchanged; they already sat correctly at the brow-width
                this still matches at the top. */}
            <G>
              <Path d="M36 46 Q28 16 53 29 Q61 38 56 61 Z" fill={furDeep} />
              <Path d="M124 46 Q132 16 107 29 Q99 38 104 61 Z" fill={furDeep} />
              <Path d="M80 26 Q120 30 122 58 L80 108 L38 58 Q40 30 80 26 Z" fill={furFox} />

              {/* muzzle — smaller than the last attempt (which let the
                  white dominate the face); a real fox's white is a modest
                  chin/lower-snout area, not most of the face. */}
              <Path d="M64 80 Q80 75 96 80 Q94 92 87 100 Q80 106 80 106 Q80 106 73 100 Q66 92 64 80 Z" fill={patch} />

              {/* eyes (native-driver blink via scale, not ry) */}
              <AnimatedG transform={eyeTransformL}>
                <Ellipse cx={62} cy={58} rx={6} ry={7} fill={ink} />
              </AnimatedG>
              <AnimatedG transform={eyeTransformR}>
                <Ellipse cx={98} cy={58} rx={6} ry={7} fill={ink} />
              </AnimatedG>

              {/* nose — on the smaller muzzle */}
              <Ellipse cx={80} cy={88} rx={5} ry={3.5} fill={ink} />

              {/* mouth — repositioned to sit on the muzzle tip below the
                  nose; four fixed shapes, cross-faded by opacity rather
                  than swapped, since path data itself can't be animated */}
              <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" opacity={mouthSad} />
              <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" opacity={mouthHappy} />
              <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" opacity={mouthContent} />
              <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" opacity={mouthSleepy} />
            </G>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
);
