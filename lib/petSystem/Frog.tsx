// ============================================================================
// lib/petSystem/Frog.tsx — the Frog companion (Sprout, per ORIGINAL.html's
// PET_OPTIONS). Built on the shared motion engine (lib/petSystem/motion.ts).
// Anatomy reference (not guessed): huge eyes bulging from the TOP of the
// head rather than the front of the face (every other pet so far has
// forward-facing eyes — a frog with front-facing eyes reads as wrong), a
// wide close-to-full-width grin instead of a small mouth, a squat wide body
// rather than a tall one, folded haunches at the sides, and webbed feet. No
// ears, no tail.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

// Frogs keep the same wide grin at every mood — only its curve direction
// changes, never its width, unlike the mammal pets' small mouths.
const MOUTH_PATHS = {
  sad: 'M40 108 Q80 90 120 108',
  happy: 'M38 100 Q80 134 122 100',
  content: 'M40 104 Q80 118 120 104',
  sleepy: 'M40 106 L120 106',
} as const;

export const Frog = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Frog({ mood, sad = false, size = 170 }, ref) {
    const green = '#6FBF4F';
    const greenDeep = '#4F9636';
    const ink = '#1C2E10';

    const idle = useIdleLoops(mood, sad, /* hasTail */ false);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(56, 46, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(104, 46, idle.eyeOpenR));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: idle.mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: idle.mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: idle.mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: idle.mouthSleepy.value }));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* folded haunches — the back legs, tucked at the sides, wider
                and darker than the body rather than free-hanging limbs */}
            <Ellipse cx={34} cy={132} rx={20} ry={28} fill={greenDeep} />
            <Ellipse cx={126} cy={132} rx={20} ry={28} fill={greenDeep} />

            {/* webbed feet — scalloped 3-lobe fans, not simple paws */}
            <Path d="M40 160 Q46 154 52 160 Q58 154 64 160 Q68 166 60 170 Q54 174 48 170 Q38 166 40 160 Z" fill={greenDeep} />
            <Path d="M96 160 Q102 154 108 160 Q114 154 120 160 Q124 166 116 170 Q110 174 104 170 Q94 166 96 160 Z" fill={greenDeep} />

            {/* body — wide and squat, not tall; frogs sit low and broad */}
            <Path
              d="M80 50 Q128 52 132 96 Q136 136 100 154 Q80 162 60 154 Q24 136 28 96 Q32 52 80 50 Z"
              fill={green}
            />

            {/* nostrils */}
            <Circle cx={72} cy={48} r={1.6} fill={ink} />
            <Circle cx={88} cy={48} r={1.6} fill={ink} />

            {/* blush — on the cheeks, between the eyes and the grin */}
            <Ellipse cx={38} cy={76} rx={8} ry={5} fill="#F2A9BC" opacity={0.45} />
            <Ellipse cx={122} cy={76} rx={8} ry={5} fill="#F2A9BC" opacity={0.45} />

            {/* mouth — wide, near full-width grin, cross-faded by opacity */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.8} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.8} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.8} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.8} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* eyes — huge, bulging from the TOP of the head rather than
                the front of the face, overlapping the body's top edge.
                This is the single most important trait: forward-facing
                eyes here would just read as a lumpy green fox. */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={56} cy={46} r={19} fill="#F3F0DC" />
              <Circle cx={56} cy={48} r={10} fill={ink} />
              <Circle cx={52} cy={43} r={2.6} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={104} cy={46} r={19} fill="#F3F0DC" />
              <Circle cx={104} cy={48} r={10} fill={ink} />
              <Circle cx={100} cy={43} r={2.6} fill="#FFFFFF" />
            </AnimatedG>

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(16 60)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(144 66) scale(0.75)" fill="#D9F0B8" />
              <Path d={SPARKLE_PATH} transform="translate(14 130) scale(0.6)" fill="#D9F0B8" />
              <Path d={SPARKLE_PATH} transform="translate(146 134) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 18) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
