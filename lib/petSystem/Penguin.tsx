// ============================================================================
// lib/petSystem/Penguin.tsx — the Penguin companion (Waddles, per
// ORIGINAL.html's PET_OPTIONS). Built on the shared motion engine
// (lib/petSystem/motion.ts). Anatomically the most different pet so far:
// no ears, no separate paws (flippers instead), no visible mouth (the beak
// carries all expression, same reasoning as the owl), and the signature
// black/white "tuxedo" coloring with orange beak and feet. hasTail is
// false — real penguins have only a stub tail buried in their feathers.
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import { useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH } from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);

export const Penguin = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Penguin({ mood, sad = false, size = 170 }, ref) {
    const black = '#232323';
    const white = '#FFFDF9';
    const beakColor = '#F0932B';
    const ink = '#161010';

    const idle = useIdleLoops(mood, sad, /* hasTail */ false);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(62, 52, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(98, 52, idle.eyeOpenR));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* body — one continuous rounded silhouette from head to feet;
                real penguins barely have a distinct neck */}
            <Path
              d="M80 24 Q116 26 120 62 Q124 92 118 122 Q114 156 80 160 Q46 156 42 122 Q36 92 40 62 Q44 26 80 24 Z"
              fill={black}
            />

            {/* flippers — flat and tapered, hugging the body's sides,
                nothing like a mammal's paw */}
            <Path d="M38 80 Q26 100 30 132 Q34 144 42 138 Q40 108 46 84 Z" fill={black} />
            <Path d="M122 80 Q134 100 130 132 Q126 144 118 138 Q120 108 114 84 Z" fill={black} />

            {/* belly — the white tuxedo front, inset within the black
                silhouette rather than a full-body base color */}
            <Path d="M80 58 Q100 60 102 90 Q104 120 98 144 Q90 154 80 154 Q70 154 62 144 Q56 120 58 90 Q60 60 80 58 Z" fill={white} />

            {/* feet — webbed and orange, peeking from under the body */}
            <Path d="M62 156 Q71 154 75 163 Q77 170 66 170 Q57 170 57 163 Q58 158 62 156 Z" fill={beakColor} />
            <Path d="M98 156 Q89 154 85 163 Q83 170 94 170 Q103 170 103 163 Q102 158 98 156 Z" fill={beakColor} />

            {/* eyes — small, set against the black head, so they need
                their own light backing to stay readable. No blush on this
                one — the head is solid black right down to the beak, so
                pink wouldn't be visible anywhere near the face; the
                catchlight is the personality cue that actually works here. */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Circle cx={62} cy={52} r={5} fill="#F5F5F0" />
              <Circle cx={62} cy={53} r={2.8} fill={ink} />
              <Circle cx={60.5} cy={51.5} r={1} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Circle cx={98} cy={52} r={5} fill="#F5F5F0" />
              <Circle cx={98} cy={53} r={2.8} fill={ink} />
              <Circle cx={96.5} cy={51.5} r={1} fill="#FFFFFF" />
            </AnimatedG>

            {/* beak — small and pointed, carries all expression; no
                separate mouth, same reasoning as the owl */}
            <Path d="M71 57 L89 57 L80 72 Z" fill={beakColor} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(20 44)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(140 50) scale(0.75)" fill="#BFE4F5" />
              <Path d={SPARKLE_PATH} transform="translate(18 122) scale(0.6)" fill="#BFE4F5" />
              <Path d={SPARKLE_PATH} transform="translate(142 126) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 4) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
