// ============================================================================
// lib/petSystem/Crab.tsx — the Coral Crab companion (Coral Cove world,
// legendary tier, world flagship — same "gets the rounded/iconic treatment"
// role Panda plays for Meadow). Built on the shared motion engine
// (lib/petSystem/motion.ts). Anatomy reference (not guessed): a wide round
// shell (Panda-style roundness), two big pincer claws instead of arms/paws,
// stalk eyes rather than a face embedded in the head, and a sideways
// sitting posture rather than the front-facing sit every mammal species
// uses — distinct from both Panda (existing legendary) and Seahorse at a
// glance.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOUTH_PATHS = {
  sad: 'M70 132 Q80 126 90 132',
  happy: 'M68 126 Q80 140 92 126',
  content: 'M70 130 Q80 136 90 130',
  sleepy: 'M72 131 L88 131',
} as const;

export const Crab = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Crab({ mood, sad = false, size = 170 }, ref) {
    const shell = '#E8654A';
    const shellDeep = '#C94E36';
    const outline = '#B8432D';
    const belly = '#FFF3E6';
    const ink = '#3A160E';

    // tailWag is repurposed to open/close the claws in sync — the shared
    // engine only cares that something consumes it, same reuse pattern
    // Axolotl and Seahorse already established for their own anatomy.
    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    const clawLeftProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 8} 36 118)`,
    }));
    const clawRightProps = useAnimatedProps(() => ({
      transform: `rotate(${-idle.tailWag.value * 8} 124 118)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(64, 76, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(96, 76, idle.eyeOpenR));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: idle.mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: idle.mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: idle.mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: idle.mouthSleepy.value }));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* claws — big pincers, animated open/close, drawn before the
                shell so the shell's lower edge overlaps their inner joints */}
            <AnimatedG animatedProps={clawLeftProps}>
              <Path d="M36 118 Q10 108 12 128 Q14 142 34 136 Z" fill={shellDeep} stroke={outline} strokeWidth={1.5} />
              <Path d="M14 122 Q4 118 6 130 Q10 138 18 132 Z" fill={shellDeep} stroke={outline} strokeWidth={1.2} />
            </AnimatedG>
            <AnimatedG animatedProps={clawRightProps}>
              <Path d="M124 118 Q150 108 148 128 Q146 142 126 136 Z" fill={shellDeep} stroke={outline} strokeWidth={1.5} />
              <Path d="M146 122 Q156 118 154 130 Q150 138 142 132 Z" fill={shellDeep} stroke={outline} strokeWidth={1.2} />
            </AnimatedG>

            {/* small walking legs, peeking from under the shell's sides */}
            <Path d="M42 148 Q30 156 24 168" fill="none" stroke={shellDeep} strokeWidth={5} strokeLinecap="round" />
            <Path d="M56 156 Q48 166 44 176" fill="none" stroke={shellDeep} strokeWidth={5} strokeLinecap="round" />
            <Path d="M118 148 Q130 156 136 168" fill="none" stroke={shellDeep} strokeWidth={5} strokeLinecap="round" />
            <Path d="M104 156 Q112 166 116 176" fill="none" stroke={shellDeep} strokeWidth={5} strokeLinecap="round" />

            {/* shell — wide and round, Panda-style roundness, this world's
                flagship silhouette */}
            <Ellipse cx={80} cy={122} rx={52} ry={40} fill={shell} stroke={outline} strokeWidth={1.5} />
            {/* cream underbelly panel breaks up the flat shell color */}
            <Ellipse cx={80} cy={138} rx={26} ry={16} fill={belly} opacity={0.9} />
            {/* shell ridge texture */}
            <Path d="M42 108 Q80 96 118 108" fill="none" stroke={outline} strokeWidth={1.2} opacity={0.5} />

            {/* stalk eyes — up on stalks rather than embedded in a head,
                the other big silhouette difference from every mammal pet */}
            <Path d="M62 90 Q60 74 64 66" fill="none" stroke={shellDeep} strokeWidth={5} strokeLinecap="round" />
            <Path d="M98 90 Q100 74 96 66" fill="none" stroke={shellDeep} strokeWidth={5} strokeLinecap="round" />
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={64} cy={76} r={9} fill="#FFFDF6" stroke={outline} strokeWidth={1} />
              <Circle cx={64} cy={77} r={5} fill={ink} />
              <Circle cx={62} cy={74.5} r={1.4} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={96} cy={76} r={9} fill="#FFFDF6" stroke={outline} strokeWidth={1} />
              <Circle cx={96} cy={77} r={5} fill={ink} />
              <Circle cx={94} cy={74.5} r={1.4} fill="#FFFFFF" />
            </AnimatedG>

            {/* blush */}
            <Ellipse cx={54} cy={110} rx={7} ry={4.5} fill="#FFA9C0" opacity={0.5} />
            <Ellipse cx={106} cy={110} rx={7} ry={4.5} fill="#FFA9C0" opacity={0.5} />

            {/* mouth — four fixed shapes cross-faded by opacity */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.4} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.4} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.4} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.4} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(10 60)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(150 66) scale(0.75)" fill="#7FE8E0" />
              <Path d={SPARKLE_PATH} transform="translate(8 150) scale(0.6)" fill="#7FE8E0" />
              <Path d={SPARKLE_PATH} transform="translate(152 154) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 12) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
