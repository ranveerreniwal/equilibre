// ============================================================================
// lib/petSystem/Cat.tsx — the Cat companion (Miso, per ORIGINAL.html's
// PET_OPTIONS). Built on the shared motion engine (lib/petSystem/motion.ts).
// Anatomy reference (not guessed): triangular ears with a curved (not
// straight) edge, almond eyes with pointed corners and a vertical slit
// pupil, puffy whisker pads that read as a "W" under the nose, a small
// triangular (not oval) nose, and real whiskers — none of which the fox or
// panda needed, so none of it was in the shared engine to begin with.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Path, G, Line, Circle } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOUTH_PATHS = {
  sad: 'M66 106 Q80 98 94 106',
  happy: 'M64 98 Q80 116 96 98',
  content: 'M68 102 Q80 110 92 102',
  sleepy: 'M68 104 L92 104',
} as const;

export const Cat = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Cat({ mood, sad = false, size = 170 }, ref) {
    const gray = '#B8C4CC';
    const grayDeep = '#8E9CA6';
    const cream = '#FFF8EE';
    const pink = '#F0A0BE';
    const iris = '#8FBF6F';
    const ink = '#231818';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    const tailAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 16} 34 140)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(59, 60, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(101, 60, idle.eyeOpenR));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: idle.mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: idle.mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: idle.mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: idle.mouthSleepy.value }));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail — long and tapered, the cat's other signature line */}
            <AnimatedG animatedProps={tailAnimatedProps}>
              <Path d="M45 170 Q52 146 40 120 Q33 98 16 96 Q0 98 4 122 Q6 149 20 169 Q30 179 45 170 Z" fill={gray} />
            </AnimatedG>

            {/* body */}
            <Ellipse cx={80} cy={130} rx={42} ry={38} fill={gray} stroke={grayDeep} strokeWidth={1} />
            <Ellipse cx={80} cy={142} rx={19} ry={21} fill={cream} />

            {/* paws */}
            <Path d="M56 160 Q67 161 67 169 Q67 177 56 177 Q45 177 45 169 Q45 161 56 160 Z" fill={gray} />
            <Path d="M104 160 Q115 161 115 169 Q115 177 104 177 Q93 177 93 169 Q93 161 104 160 Z" fill={gray} />

            {/* ears — triangular with a curved outer edge and a notch,
                not a plain straight-sided triangle */}
            <Path d="M40 34 Q30 6 58 24 Q56 36 40 34 Z" fill={gray} />
            <Path d="M46 30 Q40 12 56 24 Q54 32 46 30 Z" fill={pink} />
            <Path d="M120 34 Q130 6 102 24 Q104 36 120 34 Z" fill={gray} />
            <Path d="M114 30 Q120 12 104 24 Q106 32 114 30 Z" fill={pink} />

            {/* head — rounder than the fox's wedge, with a slight cheek
                bulge (the whisker pads) before tapering to the chin */}
            <Path
              d="M80 26 Q118 30 120 58 Q122 82 100 96 Q90 102 80 102 Q70 102 60 96 Q38 82 40 58 Q42 30 80 26 Z"
              fill={gray}
              stroke={grayDeep}
              strokeWidth={1}
            />

            {/* whisker pads — a soft cream patch under the nose, puffing
                out to the sides rather than a fox's narrow muzzle */}
            <Ellipse cx={80} cy={90} rx={23} ry={15} fill={cream} />

            {/* whiskers — thin lines radiating from the whisker pads */}
            <Line x1={54} y1={86} x2={22} y2={80} stroke="#FFFFFF" strokeWidth={1.2} opacity={0.9} />
            <Line x1={54} y1={91} x2={20} y2={91} stroke="#FFFFFF" strokeWidth={1.2} opacity={0.9} />
            <Line x1={54} y1={95} x2={22} y2={102} stroke="#FFFFFF" strokeWidth={1.2} opacity={0.9} />
            <Line x1={106} y1={86} x2={138} y2={80} stroke="#FFFFFF" strokeWidth={1.2} opacity={0.9} />
            <Line x1={106} y1={91} x2={140} y2={91} stroke="#FFFFFF" strokeWidth={1.2} opacity={0.9} />
            <Line x1={106} y1={95} x2={138} y2={102} stroke="#FFFFFF" strokeWidth={1.2} opacity={0.9} />

            {/* eyes — almond-shaped with pointed corners (a lens shape,
                not a circle) and a vertical slit pupil, the real
                distinguishing cat-eye trait */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Path d="M47 60 Q59 51 71 60 Q59 69 47 60 Z" fill={iris} />
              <Ellipse cx={59} cy={60} rx={2.4} ry={7.5} fill={ink} />
              <Circle cx={57.5} cy={55} r={1} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Path d="M89 60 Q101 51 113 60 Q101 69 89 60 Z" fill={iris} />
              <Ellipse cx={101} cy={60} rx={2.4} ry={7.5} fill={ink} />
              <Circle cx={99.5} cy={55} r={1} fill="#FFFFFF" />
            </AnimatedG>

            {/* blush — on the whisker pads, beside the nose */}
            <Ellipse cx={62} cy={90} rx={6} ry={4} fill="#F2A9BC" opacity={0.5} />
            <Ellipse cx={98} cy={90} rx={6} ry={4} fill="#F2A9BC" opacity={0.5} />

            {/* nose — small and triangular, not oval like a dog's or
                fox's */}
            <Path d="M76 84 L84 84 L80 90 Z" fill={pink} />

            {/* mouth — four fixed shapes cross-faded by opacity */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(22 42)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(138 50) scale(0.75)" fill="#C9E8B8" />
              <Path d={SPARKLE_PATH} transform="translate(18 118) scale(0.6)" fill="#C9E8B8" />
              <Path d={SPARKLE_PATH} transform="translate(142 122) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 6) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
