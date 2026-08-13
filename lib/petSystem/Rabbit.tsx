// ============================================================================
// lib/petSystem/Rabbit.tsx — the Rabbit companion (Pip, per ORIGINAL.html's
// PET_OPTIONS). Built on the shared motion engine (lib/petSystem/motion.ts).
// Anatomy reference (not guessed): tall teardrop ears, deliberately bent
// slightly asymmetrically rather than perfectly mirrored (real rabbit ears
// are flexible and rarely hang identically), big round eyes, a small
// triangular nose, small buck teeth, and a round cotton-ball tail instead of
// a swept one.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G, Rect } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOUTH_PATHS = {
  sad: 'M68 108 Q80 102 92 108',
  happy: 'M66 100 Q80 114 94 100',
  content: 'M69 104 Q80 110 91 104',
  sleepy: 'M69 106 L91 106',
} as const;

export const Rabbit = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Rabbit({ mood, sad = false, size = 170 }, ref) {
    const white = '#FFFDF9';
    const outline = '#E9DCD8';
    const pink = '#F0A0BE';
    const ink = '#241A1E';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    // A cotton-ball tail barely moves — the smallest wag range of any
    // species so far.
    const tailAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 4} 118 152)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(62, 66, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(98, 66, idle.eyeOpenR));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: idle.mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: idle.mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: idle.mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: idle.mouthSleepy.value }));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail — a round cotton-ball puff, not a swept shape */}
            <AnimatedG animatedProps={tailAnimatedProps}>
              <Circle cx={118} cy={152} r={11} fill={white} stroke={outline} strokeWidth={1.5} />
            </AnimatedG>

            {/* body — taller than wide, egg-like when sitting */}
            <Ellipse cx={80} cy={130} rx={40} ry={42} fill={white} stroke={outline} strokeWidth={1.5} />

            {/* paws */}
            <Path d="M56 162 Q66 163 66 171 Q66 178 56 178 Q46 178 46 171 Q46 163 56 162 Z" fill={white} stroke={outline} strokeWidth={1.2} />
            <Path d="M104 162 Q114 163 114 171 Q114 178 104 178 Q94 178 94 171 Q94 163 104 162 Z" fill={white} stroke={outline} strokeWidth={1.2} />

            {/* ears — tall teardrops, deliberately bent at slightly
                different angles rather than perfectly mirrored */}
            <G transform="rotate(-6 56 40)">
              <Path d="M56 8 Q46 6 44 40 Q42 62 54 66 Q64 62 62 38 Q60 14 56 8 Z" fill={white} stroke={outline} strokeWidth={1.5} />
              <Path d="M53 20 Q48 20 47 42 Q47 56 54 58 Q60 56 59 40 Q58 24 53 20 Z" fill={pink} />
            </G>
            <G transform="rotate(8 104 40)">
              <Path d="M104 6 Q116 4 118 38 Q120 62 108 66 Q98 62 100 36 Q100 12 104 6 Z" fill={white} stroke={outline} strokeWidth={1.5} />
              <Path d="M104 20 Q110 20 111 40 Q112 54 105 56 Q99 54 100 38 Q100 24 104 20 Z" fill={pink} />
            </G>

            {/* head — round with a shorter chin than the fox's wedge */}
            <Path
              d="M80 30 Q114 32 116 58 Q118 82 98 96 Q88 102 80 102 Q72 102 62 96 Q42 82 44 58 Q46 32 80 30 Z"
              fill={white}
              stroke={outline}
              strokeWidth={1.5}
            />

            {/* eyes — big and round */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={62} cy={66} r={7.5} fill={ink} />
              <Circle cx={59.5} cy={63.5} r={1.9} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={98} cy={66} r={7.5} fill={ink} />
              <Circle cx={95.5} cy={63.5} r={1.9} fill="#FFFFFF" />
            </AnimatedG>

            {/* blush */}
            <Ellipse cx={54} cy={84} rx={6} ry={4} fill="#F2A9BC" opacity={0.5} />
            <Ellipse cx={106} cy={84} rx={6} ry={4} fill="#F2A9BC" opacity={0.5} />

            {/* nose — small and triangular */}
            <Path d="M76 90 L84 90 L80 96 Z" fill={pink} />

            {/* buck teeth — small and iconic, peeking below the mouth */}
            <Rect x={76} y={104} width={4} height={6} rx={1.5} fill="#FFFFFF" stroke={outline} strokeWidth={0.5} />
            <Rect x={80} y={104} width={4} height={6} rx={1.5} fill="#FFFFFF" stroke={outline} strokeWidth={0.5} />

            {/* mouth — four fixed shapes cross-faded by opacity */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(20 46)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(140 54) scale(0.75)" fill="#F6C9DB" />
              <Path d={SPARKLE_PATH} transform="translate(16 122) scale(0.6)" fill="#F6C9DB" />
              <Path d={SPARKLE_PATH} transform="translate(144 126) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 2) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
