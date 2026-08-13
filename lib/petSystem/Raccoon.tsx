// ============================================================================
// lib/petSystem/Raccoon.tsx — the Mistwood Raccoon companion (Mistwood
// world, legendary tier, world flagship — same "gets the rounded/iconic
// treatment" role Panda plays for Meadow and Crab plays for Coral Cove).
// Built on the shared motion engine (lib/petSystem/motion.ts). Anatomy
// reference (not guessed): a dark mask patch wrapping across the eyes (the
// single most identifying raccoon feature, more than the tail), small
// rounded ears, a ringed tail alternating dark/light bands rather than a
// solid color, and a pointed lighter-furred snout.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOUTH_PATHS = {
  sad: 'M68 116 Q80 110 92 116',
  happy: 'M66 108 Q80 122 94 108',
  content: 'M69 112 Q80 118 91 112',
  sleepy: 'M70 114 L90 114',
} as const;

export const Raccoon = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Raccoon({ mood, sad = false, size = 170 }, ref) {
    const grey = '#C7C2C0';
    const greyDeep = '#A39D9A';
    const outline = '#8F8A87';
    const cream = '#FFF3E0';
    const maskColor = '#3A3532';
    const ink = '#211D1B';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    const tailAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 6} 122 148)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(60, 66, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(100, 66, idle.eyeOpenR));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: idle.mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: idle.mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: idle.mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: idle.mouthSleepy.value }));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* ringed tail — alternating dark/light bands along a curved
                path, this species' other identifying feature besides the
                mask */}
            <AnimatedG animatedProps={tailAnimatedProps}>
              <Path d="M96 138 Q118 130 134 144 Q146 156 132 168 Q112 176 100 162 Q92 150 96 138 Z" fill={grey} stroke={outline} strokeWidth={1.5} />
              <Ellipse cx={112} cy={140} rx={7} ry={9} fill={maskColor} transform="rotate(30 112 140)" />
              <Ellipse cx={126} cy={150} rx={7} ry={9} fill={maskColor} transform="rotate(50 126 150)" />
              <Ellipse cx={130} cy={164} rx={7} ry={9} fill={maskColor} transform="rotate(75 130 164)" />
            </AnimatedG>

            {/* body */}
            <Ellipse cx={80} cy={128} rx={40} ry={38} fill={grey} stroke={outline} strokeWidth={1.5} />
            <Ellipse cx={80} cy={140} rx={20} ry={14} fill={cream} opacity={0.7} />

            {/* paws */}
            <Path d="M54 156 Q66 156 68 168 Q69 178 55 178 Q41 178 42 168 Q44 156 54 156 Z" fill={greyDeep} stroke={outline} strokeWidth={1} />
            <Path d="M106 156 Q94 156 92 168 Q91 178 105 178 Q119 178 118 168 Q116 156 106 156 Z" fill={greyDeep} stroke={outline} strokeWidth={1} />

            {/* ears — small and rounded */}
            <Circle cx={48} cy={30} r={13} fill={grey} stroke={outline} strokeWidth={1.5} />
            <Circle cx={48} cy={31} r={7} fill={maskColor} opacity={0.6} />
            <Circle cx={112} cy={30} r={13} fill={grey} stroke={outline} strokeWidth={1.5} />
            <Circle cx={112} cy={31} r={7} fill={maskColor} opacity={0.6} />

            {/* head */}
            <Path
              d="M80 26 Q116 28 120 58 Q122 84 98 98 Q88 104 80 104 Q72 104 62 98 Q38 84 40 58 Q44 28 80 26 Z"
              fill={grey}
              stroke={outline}
              strokeWidth={1.5}
            />

            {/* lighter snout patch, breaks up the grey before the mask */}
            <Ellipse cx={80} cy={90} rx={18} ry={13} fill={cream} />

            {/* mask — wraps across both eyes, this species' single most
                identifying feature, more than the tail */}
            <Path d="M46 58 Q60 50 74 58 Q80 66 74 78 Q60 84 46 78 Q40 68 46 58 Z" fill={maskColor} />
            <Path d="M114 58 Q100 50 86 58 Q80 66 86 78 Q100 84 114 78 Q120 68 114 58 Z" fill={maskColor} />

            {/* eyes — small and bright within the dark mask */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={60} cy={66} r={4.5} fill="#FFFDF6" />
              <Circle cx={60} cy={67} r={2.6} fill={ink} />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={100} cy={66} r={4.5} fill="#FFFDF6" />
              <Circle cx={100} cy={67} r={2.6} fill={ink} />
            </AnimatedG>

            {/* nose */}
            <Ellipse cx={80} cy={92} rx={4.5} ry={3} fill={maskColor} />

            {/* mouth — four fixed shapes cross-faded */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.4} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.4} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.4} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.4} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(20 44)" fill="#E8D4FF" />
              <Path d={SPARKLE_PATH} transform="translate(140 50) scale(0.75)" fill="#FFF3E6" />
              <Path d={SPARKLE_PATH} transform="translate(16 122) scale(0.6)" fill="#FFF3E6" />
              <Path d={SPARKLE_PATH} transform="translate(144 126) scale(0.85)" fill="#E8D4FF" />
              <Path d={SPARKLE_PATH} transform="translate(80 8) scale(0.65)" fill="#E8D4FF" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
