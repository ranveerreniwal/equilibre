// ============================================================================
// lib/petSystem/Dog.tsx — the Dog companion (Biscuit, per ORIGINAL.html's
// PET_OPTIONS). Built on the shared motion engine (lib/petSystem/motion.ts).
// Anatomy reference (not guessed): floppy, drooping ears hanging down the
// sides of the face — the single most distinguishing silhouette trait
// versus the fox's pointed-up ears — plus a rounder, more prominent snout
// than the fox's flat wedge, a bigger shiny-eyed happy expression, and warm
// golden/biscuit coloring.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Path, G, Circle } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOUTH_PATHS = {
  sad: 'M66 118 Q80 110 94 118',
  happy: 'M62 110 Q80 130 98 110',
  content: 'M68 114 Q80 122 92 114',
  sleepy: 'M68 116 L92 116',
} as const;

export const Dog = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Dog({ mood, sad = false, size = 170 }, ref) {
    const tan = '#E8B563';
    const tanDeep = '#C98A3E';
    const cream = '#FFF8EE';
    const ink = '#241A0C';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    const tailAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 20} 28 140)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(60, 62, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(100, 62, idle.eyeOpenR));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: idle.mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: idle.mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: idle.mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: idle.mouthSleepy.value }));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail — shorter and thicker than the fox's sweeping one, a
                happy upward curl rather than a long brush */}
            <AnimatedG animatedProps={tailAnimatedProps}>
              <Path d="M42 168 Q50 146 42 124 Q36 106 22 106 Q10 108 14 128 Q18 150 28 168 Q34 176 42 168 Z" fill={tanDeep} />
            </AnimatedG>

            {/* body */}
            <Ellipse cx={80} cy={130} rx={43} ry={39} fill={tan} />
            <Ellipse cx={80} cy={142} rx={20} ry={22} fill={cream} />

            {/* paws — a little stockier than the fox's */}
            <Path d="M54 158 Q67 159 68 170 Q69 179 55 179 Q42 179 43 170 Q44 159 54 158 Z" fill={tanDeep} />
            <Path d="M106 158 Q93 159 92 170 Q91 179 105 179 Q118 179 117 170 Q116 159 106 158 Z" fill={tanDeep} />

            {/* head — rounder than the fox's wedge, no sharp point */}
            <Path
              d="M80 26 Q116 28 118 56 Q120 84 100 100 Q90 106 80 106 Q70 106 60 100 Q40 84 42 56 Q44 28 80 26 Z"
              fill={tan}
            />

            {/* ears — floppy, drooping down the sides of the face; this is
                the single biggest silhouette difference from the fox's
                pointed-up ears */}
            <Path d="M50 40 Q28 46 26 74 Q25 94 40 98 Q53 94 51 70 Q51 52 50 40 Z" fill={tanDeep} />
            <Path d="M110 40 Q132 46 134 74 Q135 94 120 98 Q107 94 109 70 Q109 52 110 40 Z" fill={tanDeep} />

            {/* muzzle — a rounder, more prominent snout than the fox's
                flat wedge, projecting further down the face */}
            <Path d="M62 76 Q80 70 98 76 Q101 96 90 108 Q80 114 70 108 Q59 96 62 76 Z" fill={cream} />

            {/* eyes — big and shiny, a round highlight for a friendly
                open look rather than the fox's simple dot */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={60} cy={62} r={7} fill={ink} />
              <Circle cx={57.5} cy={59.5} r={1.8} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={100} cy={62} r={7} fill={ink} />
              <Circle cx={97.5} cy={59.5} r={1.8} fill="#FFFFFF" />
            </AnimatedG>

            {/* blush — on the muzzle, beside the nose */}
            <Ellipse cx={64} cy={86} rx={6} ry={4} fill="#F2A9BC" opacity={0.5} />
            <Ellipse cx={96} cy={86} rx={6} ry={4} fill="#F2A9BC" opacity={0.5} />

            {/* nose — bigger and more prominent than the fox's */}
            <Ellipse cx={80} cy={104} rx={6} ry={4.5} fill={ink} />

            {/* mouth — four fixed shapes cross-faded by opacity; happy is
                a wide, toothy-reading grin */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(22 42)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(138 50) scale(0.75)" fill="#FFF0CE" />
              <Path d={SPARKLE_PATH} transform="translate(18 118) scale(0.6)" fill="#FFF0CE" />
              <Path d={SPARKLE_PATH} transform="translate(142 122) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 6) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
