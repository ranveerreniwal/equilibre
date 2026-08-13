// ============================================================================
// lib/petSystem/Seahorse.tsx — the Coral Seahorse companion (Coral Cove
// world, rare tier). Built on the shared motion engine
// (lib/petSystem/motion.ts). A deliberately different silhouette from every
// other species so far — every existing pet sits; this one stands upright.
// Anatomy reference (not guessed): a curled, prehensile tail rather than
// legs, a bony coronet crest on the head, a long tubular snout with no
// separate mouth (same "the snout tip IS the mouth" logic Owl already
// established for a beak), a single visible eye since the character is
// drawn in side profile, and a frilled dorsal fin along the back.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

export const Seahorse = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Seahorse({ mood, sad = false, size = 170 }, ref) {
    const gold = '#FFB25C';
    const goldDeep = '#E8933A';
    const outline = '#D97F2E';
    const finColor = '#FFD199';
    const ink = '#4A2C0E';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    // Dorsal fin sways with tailWag, same rotation-around-a-point technique
    // as Rabbit's ears.
    const finAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 5} 92 96)`,
    }));
    // The curled tail pulses tighter while sleepy by reusing bodySway
    // (already mood-gated to 'sleepy' by the shared engine) as a scale
    // around the curl's own center — no new engine state needed, same
    // "reuse what motion.ts already exposes" approach Axolotl took with
    // tailWag for its gills.
    const tailAnimatedProps = useAnimatedProps(() => {
      const s = 1 - idle.bodySway.value * 0.08;
      return { transform: `translate(60 148) scale(${s}) translate(-60 -148)` };
    });
    // Side-profile character — only one eye is ever on-model. eyeOpenR
    // stays unused, same tolerance hasTail:false species already rely on.
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(92, 50, idle.eyeOpenL));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* curled prehensile tail — a thick rounded stroke rather than a
                filled shape, tapering visually into the trunk below */}
            <AnimatedG animatedProps={tailAnimatedProps}>
              <Path
                d="M72 132 Q50 140 54 156 Q56 170 42 168"
                fill="none" stroke={goldDeep} strokeWidth={13} strokeLinecap="round"
              />
            </AnimatedG>

            {/* trunk — the standing body, thick rounded stroke curving from
                neck down to the tail */}
            <Path
              d="M80 66 Q98 84 90 108 Q86 128 72 134"
              fill="none" stroke={gold} strokeWidth={26} strokeLinecap="round"
            />
            {/* small ridge marks along the trunk for texture */}
            <Path d="M76 80 Q84 78 90 82" fill="none" stroke={outline} strokeWidth={1.5} strokeLinecap="round" opacity={0.6} />
            <Path d="M74 98 Q82 96 88 100" fill="none" stroke={outline} strokeWidth={1.5} strokeLinecap="round" opacity={0.6} />

            {/* small pectoral fin near the neck */}
            <Path d="M68 76 Q56 78 58 90 Q66 86 72 80 Z" fill={finColor} stroke={outline} strokeWidth={1} />

            {/* dorsal fin — a frilled comb along the back */}
            <AnimatedG animatedProps={finAnimatedProps}>
              <Path d="M92 78 Q102 76 100 84 Q94 84 92 80 Z" fill={finColor} stroke={outline} strokeWidth={1} />
              <Path d="M90 90 Q101 88 99 96 Q92 96 90 92 Z" fill={finColor} stroke={outline} strokeWidth={1} />
              <Path d="M87 102 Q98 101 96 109 Q89 108 87 104 Z" fill={finColor} stroke={outline} strokeWidth={1} />
            </AnimatedG>

            {/* head */}
            <Circle cx={84} cy={56} r={16} fill={gold} stroke={outline} strokeWidth={1.5} />

            {/* coronet — small crown spikes, this species' identifying crest */}
            <Path d="M72 42 Q70 30 76 36 Q76 30 80 38 Z" fill={goldDeep} />
            <Path d="M80 38 Q80 26 86 34 Q88 26 90 36 Z" fill={goldDeep} />
            <Path d="M90 40 Q92 30 96 38 Q98 32 98 42 Z" fill={goldDeep} />

            {/* snout — long and tubular, no separate mouth (same "beak IS
                the mouth" logic as Owl) */}
            <Path d="M98 54 Q120 50 122 58 Q120 65 98 62 Z" fill={goldDeep} stroke={outline} strokeWidth={1} />

            {/* eye — single, side-profile */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={92} cy={50} r={5} fill={ink} />
              <Circle cx={90.5} cy={48.5} r={1.4} fill="#FFFFFF" />
            </AnimatedG>

            {/* blush */}
            <Ellipse cx={80} cy={64} rx={5} ry={3.5} fill="#FF9EC1" opacity={0.4} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(24 40)" fill="#FFE9C7" />
              <Path d={SPARKLE_PATH} transform="translate(140 48) scale(0.75)" fill="#7FE8E0" />
              <Path d={SPARKLE_PATH} transform="translate(18 118) scale(0.6)" fill="#7FE8E0" />
              <Path d={SPARKLE_PATH} transform="translate(142 122) scale(0.85)" fill="#FFE9C7" />
              <Path d={SPARKLE_PATH} transform="translate(80 8) scale(0.65)" fill="#FFE9C7" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
