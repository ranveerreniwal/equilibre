// ============================================================================
// lib/petSystem/Panda.tsx — the Panda companion (Bao, per ORIGINAL.html's
// PET_OPTIONS). Second animal built on the shared body-motion engine
// (lib/petSystem/motion.ts) extracted from the Fox — same idle breathing/
// blink/mouth-crossfade/tail-sway behavior and the same 8-trick choreography
// with sparkle burst, wearing panda-specific art: round white head/body,
// black ears, black teardrop eye patches, black legs, no functional tail
// (real pandas have a short stub, so it barely animates).
// ============================================================================

import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Ellipse, Circle, Path, G } from 'react-native-svg';
import { PetMood } from './moodEngine';
import {
  useTrickEngine, useIdleLoops, PetTrick, PetHandle, SPARKLE_PATH,
} from './motion';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOUTH_PATHS = {
  sad: 'M66 118 Q80 110 94 118',
  happy: 'M64 110 Q80 128 96 110',
  content: 'M68 114 Q80 122 92 114',
  sleepy: 'M68 116 L92 116',
} as const;

export const Panda = React.memo(forwardRef<PetHandle, { mood: PetMood; sad?: boolean; size?: number }>(
  function Panda({ mood, sad = false, size = 170 }, ref) {
    const white = '#FFFDF9';
    const belly = '#F5EEE3';
    const outline = '#E9DCD8';
    const black = '#242424';
    const earShade = '#3B3B3B';
    const ink = '#161616';

    const idle = useIdleLoops(mood, sad, /* hasTail */ true);
    const trick = useTrickEngine();

    useImperativeHandle(ref, () => ({
      playTrick(t: PetTrick) { trick.playTrick(t, idle.stopIdleLoops, idle.resumeIdleLoops); },
      sadReact() { trick.sadReact(idle.stopIdleLoops, idle.resumeIdleLoops); },
    }));

    // Real pandas' tails are a short stub — a tiny nub with a much smaller
    // wag range than the fox's, not a swept shape.
    const tailAnimatedProps = useAnimatedProps(() => ({
      transform: `rotate(${idle.tailWag.value * 5} 80 168)`,
    }));
    const eyeAnimatedPropsL = useAnimatedProps(() => idle.eyeAnimatedPropsFor(56, 63, idle.eyeOpenL));
    const eyeAnimatedPropsR = useAnimatedProps(() => idle.eyeAnimatedPropsFor(104, 63, idle.eyeOpenR));
    const mouthSadProps = useAnimatedProps(() => ({ opacity: idle.mouthSad.value }));
    const mouthHappyProps = useAnimatedProps(() => ({ opacity: idle.mouthHappy.value }));
    const mouthContentProps = useAnimatedProps(() => ({ opacity: idle.mouthContent.value }));
    const mouthSleepyProps = useAnimatedProps(() => ({ opacity: idle.mouthSleepy.value }));

    return (
      <Animated.View style={trick.outerAnimatedStyle}>
        <Animated.View style={idle.innerAnimatedStyle}>
          <Svg width={size} height={size} viewBox="0 0 160 176">
            {/* tail — a small stub, mostly hidden behind the body */}
            <AnimatedG animatedProps={tailAnimatedProps}>
              <Ellipse cx={80} cy={170} rx={8} ry={7} fill={black} />
            </AnimatedG>

            {/* body — a soft belly shadow breaks up the otherwise flat
                white ellipse, and a faint outline keeps the silhouette
                readable against a pale card instead of reading as a blob */}
            <Ellipse cx={80} cy={130} rx={44} ry={40} fill={white} stroke={outline} strokeWidth={1.5} />
            <Ellipse cx={80} cy={148} rx={22} ry={16} fill={belly} />

            {/* paws — stockier than the fox's (real pandas have thick,
                block-like legs, not slender ones), same peeking-from-
                underneath treatment */}
            <Path d="M48 156 Q66 156 68 170 Q69 182 55 182 Q41 182 42 170 Q44 156 48 156 Z" fill={black} />
            <Path d="M112 156 Q94 156 92 170 Q91 182 105 182 Q119 182 118 170 Q116 156 112 156 Z" fill={black} />

            {/* ears — drawn before the head so the head shape covers their
                lower half; a subtle inner shade gives them some depth
                instead of reading as flat black discs */}
            <G>
              <Circle cx={42} cy={24} r={17} fill={black} />
              <Circle cx={42} cy={26} r={8} fill={earShade} />
              <Circle cx={118} cy={24} r={17} fill={black} />
              <Circle cx={118} cy={26} r={8} fill={earShade} />
            </G>

            {/* head — a rounded, slightly tapered wedge (wide at the
                cheeks, narrower at the chin) rather than a perfect circle,
                the same lesson the fox's head redesign already taught:
                a circle reads as a toy, a gently tapered shape reads as a
                face */}
            <Path
              d="M80 22 Q120 24 126 60 Q130 92 100 106 Q80 114 60 106 Q30 92 34 60 Q40 24 80 22 Z"
              fill={white}
              stroke={outline}
              strokeWidth={1.5}
            />

            {/* muzzle — a faint tonal bump under the nose for silhouette */}
            <Ellipse cx={80} cy={96} rx={20} ry={14} fill={belly} />

            {/* eye patches — the signature panda marking. First attempt was
                too large and too high, crowding out the white forehead and
                reading as one black mask instead of two distinct patches —
                real pandas have generous white space above (forehead),
                between (nose bridge), and below (cheek) the patches, which
                is what actually reads as "panda" rather than "raccoon."
                Modest rotated ovals, tilted outward, sitting mid-face. */}
            <Ellipse cx={56} cy={66} rx={15} ry={17} fill={black} transform="rotate(-12 56 66)" />
            <Ellipse cx={104} cy={66} rx={15} ry={17} fill={black} transform="rotate(12 104 66)" />

            {/* eyes — a small cream "window" + pupil, not a full white
                sclera (which read as a normal eyeball glued onto the patch
                rather than part of it). A catchlight on the pupil is what
                was actually missing for "personality" — a flat solid pupil
                reads as dead/emotionless no matter how well the rest of the
                face is drawn; Dog already does this, Panda didn't. Blink
                via scale, same native-driver approach as the fox. */}
            <AnimatedG animatedProps={eyeAnimatedPropsL}>
              <Ellipse cx={56} cy={63} rx={4.5} ry={5.5} fill="#F2F2F0" />
              <Ellipse cx={56} cy={64} rx={2.4} ry={2.9} fill={ink} />
              <Circle cx={55} cy={62.3} r={0.9} fill="#FFFFFF" />
            </AnimatedG>
            <AnimatedG animatedProps={eyeAnimatedPropsR}>
              <Ellipse cx={104} cy={63} rx={4.5} ry={5.5} fill="#F2F2F0" />
              <Ellipse cx={104} cy={64} rx={2.4} ry={2.9} fill={ink} />
              <Circle cx={103} cy={62.3} r={0.9} fill="#FFFFFF" />
            </AnimatedG>

            {/* blush — soft cheek color, the other classic personality cue
                a flat black/white/cream palette is otherwise missing */}
            <Ellipse cx={46} cy={90} rx={8} ry={5} fill="#F2A9BC" opacity={0.5} />
            <Ellipse cx={114} cy={90} rx={8} ry={5} fill="#F2A9BC" opacity={0.5} />

            {/* nose */}
            <Ellipse cx={80} cy={98} rx={5} ry={3.5} fill={black} />

            {/* mouth — four fixed shapes cross-faded by opacity */}
            <AnimatedPath d={MOUTH_PATHS.sad} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSadProps} />
            <AnimatedPath d={MOUTH_PATHS.happy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthHappyProps} />
            <AnimatedPath d={MOUTH_PATHS.content} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthContentProps} />
            <AnimatedPath d={MOUTH_PATHS.sleepy} stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round" animatedProps={mouthSleepyProps} />

            {/* showcase-trick sparkle burst */}
            <AnimatedG animatedProps={trick.sparkleAnimatedProps}>
              <Path d={SPARKLE_PATH} transform="translate(24 44)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(138 52) scale(0.75)" fill="#8FD8FF" />
              <Path d={SPARKLE_PATH} transform="translate(18 118) scale(0.6)" fill="#8FD8FF" />
              <Path d={SPARKLE_PATH} transform="translate(142 122) scale(0.85)" fill="#FFD866" />
              <Path d={SPARKLE_PATH} transform="translate(80 8) scale(0.65)" fill="#FFD866" />
            </AnimatedG>
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  },
));
