// ============================================================================
// lib/petSystem/Moth.tsx — the Mistwood Moth companion (Mistwood world,
// rare tier). Built on the shared motion engine (lib/petSystem/motion.ts).
// Anatomy reference (not guessed): large patterned wings with layered
// "eye spot" markings (same technique Owl already uses for feather
// patterning), thread-like antennae instead of ears, a small furry body,
// and no separate mouth (a moth's proboscis isn't independently
// expressive, same "beak IS the mouth" logic Owl established). Wings react
// to the shared breathe value as a gentle open/close, a lightweight idle
// treatment deferred from a true flutter loop per the plan's own note that
// extending motion.ts for wing-flap deserves real usage to design against
// first.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);

export const Moth = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Moth({ mood, sad = false, size = 170 }, ref) {
    const wing = '#B9A8D9';
    const wingDeep = '#9A85C4';
    const wingTrim = '#FFF3E6';
    const outline = '#8A72B8';
    const body = '#6B5B94';
    const ink = '#2E2445';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    // Wings open a little wider on each breath-in, a gentle idle treatment
    // reusing the shared breathe value rather than a dedicated flutter loop.
    const wingLeftProps = useAnimatedProps(() => ({
      transform: `translate(64 84) rotate(${-8 - idle.breathe.value * 6}) translate(-64 -84)`,
    }));
    const wingRightProps = useAnimatedProps(() => ({
      transform: `translate(96 84) rotate(${8 + idle.breathe.value * 6}) translate(-96 -84)`,
    }));
    // Antennae sway with tailWag, same repurposing pattern every Coral Cove
    // species already established for anatomy that isn't a literal tail.
    const antennaLeftProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 4} 68 40)`,
    }));
    const antennaRightProps = useAnimatedProps(() => ({
      transform: `rotate(${-idle.tailWag.value * 4} 92 40)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(72, 56, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(88, 56, idle.eyeOpenR));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* wings — drawn behind the body, large with layered eye-spot
                markings */}
            <AnimatedG animatedProps={wingLeftProps}>
              <Path d="M64 84 Q10 60 6 108 Q4 148 46 140 Q66 132 64 84 Z" fill={wing} stroke={outline} strokeWidth={1.5} />
              <Path d="M64 84 Q26 70 24 100 Q22 126 50 122 Q64 116 64 84 Z" fill={wingDeep} opacity={0.5} />
              <Circle cx={30} cy={98} r={9} fill={wingTrim} opacity={0.8} />
              <Circle cx={30} cy={98} r={4} fill={wingDeep} />
            </AnimatedG>
            <AnimatedG animatedProps={wingRightProps}>
              <Path d="M96 84 Q150 60 154 108 Q156 148 114 140 Q94 132 96 84 Z" fill={wing} stroke={outline} strokeWidth={1.5} />
              <Path d="M96 84 Q134 70 136 100 Q138 126 110 122 Q96 116 96 84 Z" fill={wingDeep} opacity={0.5} />
              <Circle cx={130} cy={98} r={9} fill={wingTrim} opacity={0.8} />
              <Circle cx={130} cy={98} r={4} fill={wingDeep} />
            </AnimatedG>

            {/* small lower wing pair, static, peeking below the main wings */}
            <Path d="M66 100 Q40 118 44 140 Q60 138 68 116 Z" fill={wingDeep} opacity={0.7} />
            <Path d="M94 100 Q120 118 116 140 Q100 138 92 116 Z" fill={wingDeep} opacity={0.7} />

            {/* body — small and furry-round */}
            <Ellipse cx={80} cy={98} rx={14} ry={34} fill={body} stroke={outline} strokeWidth={1.5} />

            {/* head */}
            <Circle cx={80} cy={54} r={18} fill={body} stroke={outline} strokeWidth={1.5} />

            {/* antennae — thread-like, this species' identifying feature
                instead of ears */}
            <AnimatedG animatedProps={antennaLeftProps}>
              <Path d="M68 40 Q56 22 60 10" fill="none" stroke={wingDeep} strokeWidth={2} strokeLinecap="round" />
              <Circle cx={60} cy={10} r={2.5} fill={wingDeep} />
            </AnimatedG>
            <AnimatedG animatedProps={antennaRightProps}>
              <Path d="M92 40 Q104 22 100 10" fill="none" stroke={wingDeep} strokeWidth={2} strokeLinecap="round" />
              <Circle cx={100} cy={10} r={2.5} fill={wingDeep} />
            </AnimatedG>

            {/* eyes — no separate mouth, a proboscis isn't independently
                expressive */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={72} cy={56} r={5} fill={ink} />
              <Circle cx={70.7} cy={54.5} r={1.3} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={88} cy={56} r={5} fill={ink} />
              <Circle cx={86.7} cy={54.5} r={1.3} fill="#FFFFFF" />
            </AnimatedG>

            {/* small proboscis curl */}
            <Path d="M80 64 Q84 70 80 74 Q76 70 80 64 Z" fill={wingDeep} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(16 36)" fill="#E8D4FF" />
              <Path d={SPARKLE_PATH} transform="translate(144 42) scale(0.75)" fill="#FFF3E6" />
              <Path d={SPARKLE_PATH} transform="translate(12 116) scale(0.6)" fill="#FFF3E6" />
              <Path d={SPARKLE_PATH} transform="translate(148 120) scale(0.85)" fill="#E8D4FF" />
              <Path d={SPARKLE_PATH} transform="translate(80 2) scale(0.65)" fill="#E8D4FF" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
