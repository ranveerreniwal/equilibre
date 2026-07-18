// ============================================================================
// lib/petSystem/Panda.tsx — the Panda companion (Bao, per ORIGINAL.html's
// PET_OPTIONS). Second animal built on the shared body-motion engine
// (lib/petSystem/motion.ts) extracted from the Fox — same idle breathing/
// blink/mouth-crossfade/tail-sway behavior and the same 8-trick choreography
// with sparkle burst, wearing panda-specific art: round white head/body,
// black ears, black teardrop eye patches, black legs, no functional tail
// (real pandas have a short stub, so it barely animates).
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import {
  useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH,
} from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOUTH_PATHS = {
  sad: 'M66 110 Q80 102 94 110',
  happy: 'M64 102 Q80 120 96 102',
  content: 'M68 106 Q80 114 92 106',
  sleepy: 'M68 108 L92 108',
} as const;

export const Panda = forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Panda({ mood, sad = false, size = 170 }, ref) {
    const white = '#FFFDF9';
    const cream = '#FFF8EE';
    const black = '#242424';
    const ink = '#161616';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    // Real pandas' tails are a short stub — a tiny nub with a much smaller
    // wag range than the fox's, not a swept shape.
    const tailAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 5} 80 168)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(58, 62, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(102, 62, idle.eyeOpenR));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: idle.mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: idle.mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: idle.mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: idle.mouthSleepy.value }));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail — a small stub, mostly hidden behind the body */}
            <AnimatedG animatedProps={tailAnimatedProps}>
              <Ellipse cx={80} cy={170} rx={8} ry={7} fill={black} />
            </AnimatedG>

            {/* body */}
            <Ellipse cx={80} cy={130} rx={44} ry={40} fill={white} />

            {/* paws — black legs, same peeking-from-underneath treatment
                as the fox's */}
            <Path d="M56 160 Q67 161 67 169 Q67 177 56 177 Q45 177 45 169 Q45 161 56 160 Z" fill={black} />
            <Path d="M104 160 Q115 161 115 169 Q115 177 104 177 Q93 177 93 169 Q93 161 104 160 Z" fill={black} />

            {/* ears — drawn before the head so the head circle covers
                their lower half, reading as sitting behind it */}
            <Circle cx={46} cy={28} r={15} fill={black} />
            <Circle cx={114} cy={28} r={15} fill={black} />

            {/* head — round, not a wedge; pandas read as round-faced */}
            <Circle cx={80} cy={62} r={40} fill={white} />

            {/* muzzle — a faint tonal bump for silhouette, same idea as
                the fox's cream patch but far more subtle since the head is
                already white */}
            <Ellipse cx={80} cy={90} rx={24} ry={17} fill={cream} />

            {/* eye patches — the signature panda marking: two black
                teardrops, each rotated outward from vertical */}
            <G transform="rotate(-14 58 62)">
              <Ellipse cx={58} cy={62} rx={13} ry={17} fill={black} />
            </G>
            <G transform="rotate(14 102 62)">
              <Ellipse cx={102} cy={62} rx={13} ry={17} fill={black} />
            </G>

            {/* eyes — small sclera + pupil inside each patch so they stay
                readable against the black marking; blink via scale, same
                native-driver approach as the fox */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Ellipse cx={58} cy={62} rx={5} ry={6} fill="#F2F2F0" />
              <Ellipse cx={58} cy={63} rx={2.4} ry={2.8} fill={ink} />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Ellipse cx={102} cy={62} rx={5} ry={6} fill="#F2F2F0" />
              <Ellipse cx={102} cy={63} rx={2.4} ry={2.8} fill={ink} />
            </AnimatedG>

            {/* nose */}
            <Ellipse cx={80} cy={92} rx={5} ry={3.5} fill={black} />

            {/* mouth — four fixed shapes cross-faded by opacity */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(24 44)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(138 52) scale(0.75)" fill="#8FD8FF" />
              <Path d={SPARKLE_PATH} transform="translate(18 118) scale(0.6)" fill="#8FD8FF" />
              <Path d={SPARKLE_PATH} transform="translate(142 122) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 8) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
);
