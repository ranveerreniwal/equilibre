// ============================================================================
// lib/petSystem/Owl.tsx — the Owl companion (Zuri, per ORIGINAL.html's
// PET_OPTIONS). Built on the shared motion engine (lib/petSystem/motion.ts).
// Anatomy reference (not guessed): a facial disc (the flat ring of feathers
// around the eyes that reads as "owl" faster than the beak does), oversized
// forward-facing round eyes with an amber iris ring, a small rounded-diamond
// beak, small pointed ear tufts, folded wings instead of arms, and tiny feet
// mostly hidden under body feathers — no separate mouth (the beak IS the
// mouth), unlike the mammal pets.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);

export const Owl = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Owl({ mood, sad = false, size = 170 }, ref) {
    const feather = '#9C6B45';
    const featherDeep = '#7A4F30';
    const disc = '#F3E3C8';
    const amber = '#F2B33D';
    const beakColor = '#E8862E';
    const feet = '#E8862E';
    const ink = '#231207';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    // Owls don't wag a tail — the small tail feathers just settle with a
    // faint sway, a much smaller range than a fox's or even the panda's.
    const tailAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 3} 80 172)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(58, 66, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(102, 66, idle.eyeOpenR));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail feathers — a small fan poking out from under the body */}
            <AnimatedG animatedProps={tailAnimatedProps}>
              <Path d="M68 168 L80 150 L92 168 Z" fill={featherDeep} />
            </AnimatedG>

            {/* body — an egg shape, taller than wide, the "basic oval body"
                every owl reference agrees on */}
            <Ellipse cx={80} cy={128} rx={40} ry={44} fill={feather} stroke="#6B4426" strokeWidth={1.5} />

            {/* folded wings — tapered paths hugging the body's sides,
                not free-floating arms */}
            <Path d="M40 100 Q28 118 34 148 Q40 158 48 150 Q46 122 52 104 Z" fill={featherDeep} />
            <Path d="M120 100 Q132 118 126 148 Q120 158 112 150 Q114 122 108 104 Z" fill={featherDeep} />

            {/* feet — small and mostly hidden under belly feathers */}
            <Ellipse cx={66} cy={172} rx={7} ry={5} fill={feet} />
            <Ellipse cx={94} cy={172} rx={7} ry={5} fill={feet} />

            {/* head — barely a separate shape from the body (owls have
                almost no visible neck), same feather color */}
            <Ellipse cx={80} cy={58} rx={40} ry={38} fill={feather} stroke="#6B4426" strokeWidth={1.5} />

            {/* ear tufts — small, pointed, optional-but-iconic */}
            <Path d="M48 28 Q44 10 58 22 Q56 30 48 28 Z" fill={feather} />
            <Path d="M112 28 Q116 10 102 22 Q104 30 112 28 Z" fill={feather} />

            {/* facial disc — the flat, round-to-heart-shaped ring of
                feathers around the eyes; this is what reads as "owl"
                fastest, more than the beak or the wings */}
            <Ellipse cx={80} cy={64} rx={32} ry={30} fill={disc} />

            {/* eyes — oversized, forward-facing, amber iris ring around a
                black pupil with a highlight, not almond mammal eyes */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={58} cy={66} r={16} fill="#FFFDF6" />
              <Circle cx={58} cy={66} r={13.5} fill={amber} />
              <Circle cx={58} cy={67} r={7} fill={ink} />
              <Circle cx={55} cy={63} r={2.2} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={102} cy={66} r={16} fill="#FFFDF6" />
              <Circle cx={102} cy={66} r={13.5} fill={amber} />
              <Circle cx={102} cy={67} r={7} fill={ink} />
              <Circle cx={99} cy={63} r={2.2} fill="#FFFFFF" />
            </AnimatedG>

            {/* blush — on the facial disc, below-outside the eyes */}
            <Ellipse cx={50} cy={78} rx={7} ry={4} fill="#F2A9BC" opacity={0.45} />
            <Ellipse cx={110} cy={78} rx={7} ry={4} fill="#F2A9BC" opacity={0.45} />

            {/* beak — small, short, a rounded diamond rather than a sharp
                triangle for a softer cartoon read; no separate mouth, the
                beak is the mouth */}
            <Path d="M80 82 Q86 86 84 94 Q80 100 76 94 Q74 86 80 82 Z" fill={beakColor} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(20 40)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(140 48) scale(0.75)" fill="#FFEFC2" />
              <Path d={SPARKLE_PATH} transform="translate(16 120) scale(0.6)" fill="#FFEFC2" />
              <Path d={SPARKLE_PATH} transform="translate(144 124) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 4) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
