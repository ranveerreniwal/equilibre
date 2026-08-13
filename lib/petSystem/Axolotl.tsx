// ============================================================================
// lib/petSystem/Axolotl.tsx — the Coral Axolotl companion (Coral Cove world,
// common tier). Built on the shared motion engine (lib/petSystem/motion.ts).
// Anatomy reference (not guessed): a wide, flat head with almost no neck,
// three feathery external gill fronds fanned on each side of the head (the
// single most identifying axolotl feature — more than the smile), tiny dot
// eyes set wide apart, a permanently wide flat "smile" mouth, stubby
// underdeveloped legs, and a flat paddle-shaped tail rather than a swept
// mammal tail.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOUTH_PATHS = {
  sad: 'M60 100 Q80 92 100 100',
  happy: 'M58 92 Q80 112 102 92',
  content: 'M60 96 Q80 104 100 96',
  sleepy: 'M62 98 L98 98',
} as const;

export const Axolotl = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Axolotl({ mood, sad = false, size = 170 }, ref) {
    const blush = '#F5C6DE';
    const blushDeep = '#E8A4C6';
    const outline = '#DDA6C0';
    const gillPink = '#FF8FB3';
    const ink = '#3A1F2C';

    // tailWag is repurposed to sway the gill fronds instead of a literal
    // tail — the shared engine only cares that *something* consumes it, per
    // motion.ts's own header, so this needed zero engine changes.
    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    const gillsLeftProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 6} 38 56)`,
    }));
    const gillsRightProps = useAnimatedProps(() => ({
      transform: `rotate(${-idle.tailWag.value * 6} 122 56)`,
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
            {/* flat paddle tail — poking out from behind the body, low range */}
            <Path d="M80 168 Q68 176 64 166 Q80 158 96 166 Q92 176 80 168 Z" fill={blush} stroke={outline} strokeWidth={1.2} />

            {/* body — wide and low-slung, almost no neck to the head */}
            <Ellipse cx={80} cy={132} rx={42} ry={36} fill={blush} stroke={outline} strokeWidth={1.5} />
            <Ellipse cx={80} cy={144} rx={20} ry={12} fill={blushDeep} opacity={0.55} />

            {/* stubby legs — small and underdeveloped, just peeking out */}
            <Ellipse cx={50} cy={158} rx={10} ry={7} fill={blush} stroke={outline} strokeWidth={1} />
            <Ellipse cx={110} cy={158} rx={10} ry={7} fill={blush} stroke={outline} strokeWidth={1} />

            {/* gill fronds — three layered feathery shapes per side, the
                single most identifying axolotl feature */}
            <AnimatedG animatedProps={gillsLeftProps}>
              <Path d="M40 40 Q18 36 20 54 Q30 50 40 48 Z" fill={gillPink} stroke={outline} strokeWidth={1} />
              <Path d="M38 52 Q14 52 18 68 Q30 62 40 60 Z" fill={gillPink} stroke={outline} strokeWidth={1} />
              <Path d="M40 64 Q18 68 24 82 Q32 74 42 70 Z" fill={gillPink} stroke={outline} strokeWidth={1} />
            </AnimatedG>
            <AnimatedG animatedProps={gillsRightProps}>
              <Path d="M120 40 Q142 36 140 54 Q130 50 120 48 Z" fill={gillPink} stroke={outline} strokeWidth={1} />
              <Path d="M122 52 Q146 52 142 68 Q130 62 120 60 Z" fill={gillPink} stroke={outline} strokeWidth={1} />
              <Path d="M120 64 Q142 68 136 82 Q128 74 118 70 Z" fill={gillPink} stroke={outline} strokeWidth={1} />
            </AnimatedG>

            {/* head — wide and flat, blending straight into the body */}
            <Path
              d="M80 26 Q118 28 122 56 Q124 78 104 90 Q92 96 80 96 Q68 96 56 90 Q36 78 38 56 Q42 28 80 26 Z"
              fill={blush}
              stroke={outline}
              strokeWidth={1.5}
            />

            {/* eyes — tiny dots, set wide apart */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={60} cy={62} r={4} fill={ink} />
              <Circle cx={58.8} cy={60.8} r={1.1} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={100} cy={62} r={4} fill={ink} />
              <Circle cx={98.8} cy={60.8} r={1.1} fill="#FFFFFF" />
            </AnimatedG>

            {/* blush */}
            <Ellipse cx={52} cy={76} rx={6} ry={4} fill="#FF9EC1" opacity={0.5} />
            <Ellipse cx={108} cy={76} rx={6} ry={4} fill="#FF9EC1" opacity={0.5} />

            {/* mouth — permanently wide "smile," four fixed shapes cross-faded */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(16 44)" fill="#7FE8E0" />
              <Path d={SPARKLE_PATH} transform="translate(144 50) scale(0.75)" fill="#FFD8EA" />
              <Path d={SPARKLE_PATH} transform="translate(14 122) scale(0.6)" fill="#FFD8EA" />
              <Path d={SPARKLE_PATH} transform="translate(146 126) scale(0.85)" fill="#7FE8E0" />
              <Path d={SPARKLE_PATH} transform="translate(80 6) scale(0.65)" fill="#7FE8E0" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
