// ============================================================================
// lib/petSystem/Hedgehog.tsx — the Mistwood Hedgehog companion (Mistwood
// world, common tier). Built on the shared motion engine
// (lib/petSystem/motion.ts). Anatomy reference (not guessed): a round cream
// body, a radial fan of small triangular spikes covering the back and top
// of the head (same "layered shapes around an ellipse" technique Panda uses
// for its ears, just many more and smaller), a small pointed snout, tiny
// dark eyes, and a minimal stub tail (real hedgehogs barely have one).
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOUTH_PATHS = {
  sad: 'M70 112 Q80 106 90 112',
  happy: 'M68 104 Q80 118 92 104',
  content: 'M70 108 Q80 114 90 108',
  sleepy: 'M72 110 L88 110',
} as const;

// One spike, reused at many rotations around the body's radial fan.
function spike(rotateDeg: number, cx: number, cy: number, color: string) {
  return (
    <Path
      key={rotateDeg}
      d="M0 -30 L5 -14 L-5 -14 Z"
      fill={color}
      transform={`translate(${cx} ${cy}) rotate(${rotateDeg})`}
    />
  );
}

export const Hedgehog = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Hedgehog({ mood, sad = false, size = 170 }, ref) {
    const cream = '#FFF3E0';
    const face = '#FFFDF9';
    const outline = '#E8D4B8';
    const spikeColor = '#C9A876';
    const spikeDeep = '#B08F5E';
    const ink = '#3A2C18';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    // The whole spike fan sways a small amount with tailWag, since a real
    // hedgehog's stub tail barely moves on its own — this reads better than
    // wagging a near-invisible tail.
    const spikesAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 2} 80 90)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(64, 92, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(96, 92, idle.eyeOpenR));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: idle.mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: idle.mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: idle.mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: idle.mouthSleepy.value }));

    const spikeAngles = [-70, -50, -30, -12, 12, 30, 50, 70, -60, -20, 20, 60];

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* stub tail — barely there, just peeking out */}
            <Ellipse cx={80} cy={168} rx={7} ry={5} fill={cream} stroke={outline} strokeWidth={1} />

            {/* radial spike fan — covers the back/top, drawn behind the body */}
            <AnimatedG animatedProps={spikesAnimatedProps}>
              {spikeAngles.map((a, i) => spike(a, 80, 90, i % 2 === 0 ? spikeColor : spikeDeep))}
            </AnimatedG>

            {/* body — round, cream */}
            <Ellipse cx={80} cy={128} rx={42} ry={38} fill={cream} stroke={outline} strokeWidth={1.5} />

            {/* stubby feet peeking from underneath */}
            <Ellipse cx={56} cy={160} rx={9} ry={6} fill={cream} stroke={outline} strokeWidth={1} />
            <Ellipse cx={104} cy={160} rx={9} ry={6} fill={cream} stroke={outline} strokeWidth={1} />

            {/* pale face — the front "clearing" in the spike fan */}
            <Ellipse cx={80} cy={92} rx={30} ry={28} fill={face} stroke={outline} strokeWidth={1.5} />

            {/* small pointed snout */}
            <Path d="M80 108 Q94 108 96 118 Q94 126 80 122 Q66 126 64 118 Q66 108 80 108 Z" fill={face} stroke={outline} strokeWidth={1.2} />
            <Circle cx={80} cy={116} r={3} fill={ink} />

            {/* eyes */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={64} cy={92} r={5.5} fill={ink} />
              <Circle cx={62.5} cy={90.3} r={1.5} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={96} cy={92} r={5.5} fill={ink} />
              <Circle cx={94.5} cy={90.3} r={1.5} fill="#FFFFFF" />
            </AnimatedG>

            {/* blush */}
            <Ellipse cx={62} cy={104} rx={6} ry={4} fill="#F2A9BC" opacity={0.5} />
            <Ellipse cx={98} cy={104} rx={6} ry={4} fill="#F2A9BC" opacity={0.5} />

            {/* mouth — four fixed shapes cross-faded */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.2} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(18 46)" fill="#B79CE8" />
              <Path d={SPARKLE_PATH} transform="translate(142 52) scale(0.75)" fill="#E8D4FF" />
              <Path d={SPARKLE_PATH} transform="translate(14 122) scale(0.6)" fill="#E8D4FF" />
              <Path d={SPARKLE_PATH} transform="translate(146 126) scale(0.85)" fill="#B79CE8" />
              <Path d={SPARKLE_PATH} transform="translate(80 6) scale(0.65)" fill="#B79CE8" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
