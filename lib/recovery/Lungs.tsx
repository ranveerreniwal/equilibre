// ============================================================================
// lib/recovery/Lungs.tsx — Tobacco's recovery visualization: simple,
// procedural SVG lungs that animate toward "healthy" as real smoke-free
// days accumulate, driven entirely by lib/recovery/tobaccoTimeline.ts's
// sourced milestone channels (breathingEase, vitality, clearProgress, glow)
// — nothing here is decorative-only or invented.
// ----------------------------------------------------------------------------
// Built on React Native's built-in Animated API (no Reanimated in this
// project), same technique as lib/petSystem/Fox.tsx: idle motion (a gentle
// constant breathing loop) plus data-driven transitions (the four channels
// above, eased in whenever daysSmokeFree changes — never a snap-cut).
//
// Color recovery is a double-layer crossfade (an "unhealthy" lung shape
// under a "healthy" one, opacity-animated) rather than animating the fill
// color directly — opacity is native-driver-safe and keeps every animated
// value on the same fast path, which a direct color-string interpolation
// (JS-thread only) would not be.
//
// Tissue/tar tones below are fixed anatomical colors, not theme-derived —
// same reasoning as Fox's fixed fur color: this needs to read as lungs
// recovering, not as app chrome. It still sits on a Card whose own
// background adapts to the theme, and the fixed tones have enough contrast
// against both a light and a near-black card. The one theme-derived color is
// the achievement glow, which is a UI signal, not anatomy.
// ============================================================================

import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Path, Rect, Circle, Ellipse, G, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from '../ThemeProvider';
import { computeTobaccoRecoveryChannels } from './tobaccoTimeline';
import { computeVapingRecoveryChannels } from './vapingTimeline';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);

// Center/edge pairs for each lung's radial gradient (a light-from-upper-left
// read, for volume) rather than a flat fill.
const UNHEALTHY_LIGHT = '#9C8C90';
const UNHEALTHY = '#8B7B7F';      // dull, tar-dulled tissue
const HEALTHY_LIGHT = '#FF8FB5';
const HEALTHY = '#FF6FA0';        // real lung tissue is pink when healthy — also close to the app's rose
const TAR = '#3A2A22';            // tar/soot deposits
const AIRWAY = '#9E7F8C';         // trachea/bronchi — cartilage, not part of the recovery channels; kept a shade deeper than the tissue tones so it still reads on a light card

const LEFT_LUNG = 'M56 72 C34 70 14 90 13 122 C12 150 26 172 52 172 C63 172 70 163 68 146 C73 133 71 114 65 100 C62 92 59 82 56 72 Z';
const RIGHT_LUNG = 'M104 72 C126 70 146 90 147 122 C148 150 134 172 108 172 C97 172 90 163 92 146 C87 133 89 114 95 100 C98 92 101 82 104 72 Z';

// Fixed, hand-tuned scatter (not a mirror of each other) so the tar marks
// read as organic mottling rather than a printed pattern. [cx, cy, r].
const LEFT_SPECKLES: [number, number, number][] = [
  [36, 102, 2.6], [48, 96, 2.1], [28, 120, 3], [42, 116, 2.3],
  [54, 132, 2.7], [33, 144, 2], [46, 156, 3.1], [58, 140, 1.8],
];
const RIGHT_SPECKLES: [number, number, number][] = [
  [124, 98, 2.8], [112, 108, 2], [132, 118, 3.2], [118, 128, 2.2],
  [104, 138, 2.6], [128, 150, 2], [110, 158, 2.9], [96, 146, 1.9],
];

export interface LungsProps {
  daysSmokeFree: number;
  size?: number;
  // 'vaping' skips the tar-speckle animation entirely — vaping doesn't
  // involve combustion, so the "tar clearing" visual (and the
  // clearProgress channel it's driven by) doesn't have a real vaping
  // equivalent to represent. See lib/recovery/vapingTimeline.ts's header
  // for why its milestone set is deliberately different, not just
  // recomputed from the same smoking-specific channels.
  variant?: 'smoking' | 'vaping';
}

export function Lungs({ daysSmokeFree, size = 150, variant = 'smoking' }: LungsProps) {
  const { palette } = useTheme();

  const vitalityAnim = useRef(new Animated.Value(0)).current;
  const speckleAnim = useRef(new Animated.Value(1)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const easeAnim = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  // Data-driven: eases toward the new channel targets whenever real
  // smoke/vape-free days change, never a snap — same "recovering," not
  // "reset," feel the rest of the app's transitions use.
  useEffect(() => {
    const duration = 900;
    const easing = Easing.inOut(Easing.cubic);
    if (variant === 'vaping') {
      const c = computeVapingRecoveryChannels(daysSmokeFree);
      Animated.parallel([
        Animated.timing(vitalityAnim, { toValue: c.vitality, duration, easing, useNativeDriver: true }),
        // No tar to clear here — speckles stay fully hidden regardless of
        // days free (see the render below, which also skips the group
        // entirely for this variant; keeping the animated value at 0 too
        // so nothing could flash in if that ever changes).
        Animated.timing(speckleAnim, { toValue: 0, duration, easing, useNativeDriver: true }),
        Animated.timing(glowAnim, { toValue: c.glow, duration, easing, useNativeDriver: true }),
        Animated.timing(easeAnim, { toValue: c.breathingEase, duration, easing, useNativeDriver: true }),
      ]).start();
      return;
    }
    const c = computeTobaccoRecoveryChannels(daysSmokeFree);
    Animated.parallel([
      Animated.timing(vitalityAnim, { toValue: c.vitality, duration, easing, useNativeDriver: true }),
      Animated.timing(speckleAnim, { toValue: 1 - c.clearProgress, duration, easing, useNativeDriver: true }),
      Animated.timing(glowAnim, { toValue: c.glow, duration, easing, useNativeDriver: true }),
      Animated.timing(easeAnim, { toValue: c.breathingEase, duration, easing, useNativeDriver: true }),
    ]).start();
  }, [daysSmokeFree, variant, vitalityAnim, speckleAnim, glowAnim, easeAnim]);

  // Idle: a constant gentle breathing loop, same "always alive" idea as
  // Fox's breathing — kept simple and unvarying rather than also tying its
  // speed to a channel, per the brief's "simple and smooth over detailed."
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breathe]);

  const breatheScaleY = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });
  // Rest-state tension: a labored/just-quit chest sits slightly compressed;
  // an eased one sits fully relaxed. Directly reflects the
  // "bronchial tubes relax, breathing gets easier" milestone.
  const restScaleX = easeAnim.interpolate({ inputRange: [0, 1], outputRange: [0.93, 1] });

  return (
    // The combined rest-tension + breathing scale needs two independent
    // Animated.Values in one transform — that's a plain RN transform array,
    // which only a real Animated.View supports (react-native-svg's own
    // `transform` prop takes a single pre-built string, as used below for
    // the bronchi). Same split Fox.tsx uses: RN Animated.View for combined
    // transforms, react-native-svg's own animated props for everything else.
    <Animated.View style={{ transform: [{ scaleX: restScaleX }, { scaleY: breatheScaleY }] }}>
      <Svg width={size} height={size} viewBox="0 0 160 180">
        <Defs>
          <RadialGradient id="glowGrad" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={palette.accent} stopOpacity={0.55} />
            <Stop offset="100%" stopColor={palette.accent} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="unhealthyGrad" cx="34%" cy="28%" r="80%">
            <Stop offset="0%" stopColor={UNHEALTHY_LIGHT} stopOpacity={1} />
            <Stop offset="100%" stopColor={UNHEALTHY} stopOpacity={1} />
          </RadialGradient>
          <RadialGradient id="healthyGrad" cx="34%" cy="28%" r="80%">
            <Stop offset="0%" stopColor={HEALTHY_LIGHT} stopOpacity={1} />
            <Stop offset="100%" stopColor={HEALTHY} stopOpacity={1} />
          </RadialGradient>
        </Defs>

        <AnimatedEllipse cx={80} cy={112} rx={78} ry={84} fill="url(#glowGrad)" opacity={glowAnim} />

        <Rect x={71} y={6} width={18} height={48} rx={9} fill={AIRWAY} />
        <Path d="M76 50 Q60 60 56 72" stroke={AIRWAY} strokeWidth={8} strokeLinecap="round" fill="none" />
        <Path d="M84 50 Q100 60 104 72" stroke={AIRWAY} strokeWidth={8} strokeLinecap="round" fill="none" />

        <Path d={LEFT_LUNG} fill="url(#unhealthyGrad)" />
        <AnimatedPath d={LEFT_LUNG} fill="url(#healthyGrad)" opacity={vitalityAnim} />
        <Path d={RIGHT_LUNG} fill="url(#unhealthyGrad)" />
        <AnimatedPath d={RIGHT_LUNG} fill="url(#healthyGrad)" opacity={vitalityAnim} />

        {/* soft upper-left sheen per lobe, for roundness rather than a flat fill */}
        <Ellipse cx={34} cy={100} rx={11} ry={16} fill="#FFFFFF" opacity={0.14} transform="rotate(-18 34 100)" />
        <Ellipse cx={126} cy={100} rx={11} ry={16} fill="#FFFFFF" opacity={0.14} transform="rotate(18 126 100)" />

        {variant === 'smoking' && (
          <AnimatedG opacity={speckleAnim}>
            {LEFT_SPECKLES.map(([cx, cy, r], i) => <Circle key={`l${i}`} cx={cx} cy={cy} r={r} fill={TAR} fillOpacity={0.8} />)}
            {RIGHT_SPECKLES.map(([cx, cy, r], i) => <Circle key={`r${i}`} cx={cx} cy={cy} r={r} fill={TAR} fillOpacity={0.8} />)}
          </AnimatedG>
        )}
      </Svg>
    </Animated.View>
  );
}
