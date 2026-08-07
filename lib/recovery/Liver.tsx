// ============================================================================
// lib/recovery/Liver.tsx — Alcohol's recovery visualization: procedural SVG
// liver that animates toward "healthy" as a real, logged alcohol-free streak
// grows, driven by lib/recovery/alcoholTimeline.ts's sourced channels
// (vitality, clearProgress, glow). Same technique as lib/recovery/Lungs.tsx
// and lib/petSystem/Fox.tsx — see Lungs.tsx's header for the full rationale
// on the native-driver-safe crossfade approach; not repeated here.
// ----------------------------------------------------------------------------
// One shape, not a paired pair like the lungs — the liver is a single organ.
// The "fat marbling" that fades as clearProgress rises stands in for the
// documented liver-fat reduction (Mehta et al., BMJ Open 2018) — pale,
// patchy ellipses rather than lungs' dark tar dots, closer to how fatty
// liver actually reads (a paler, yellowish mottling, not spotting).
// ============================================================================

import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Path, Ellipse, G, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from '../ThemeProvider';
import { computeAlcoholRecoveryChannels } from './alcoholTimeline';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);

const UNHEALTHY_LIGHT = '#BBA184';
const UNHEALTHY = '#A68A6B';  // dull, fatty tan-brown
const HEALTHY_LIGHT = '#B5636B';
const HEALTHY = '#9C4A52';    // healthy liver reads reddish-brown — kept rose-leaning to sit with the app's palette
const FAT = '#E8D9A0';        // fatty (steatotic) marbling — pale/yellow, not dark, unlike tobacco's tar

const LIVER_BODY = 'M42 68 C26 74 15 94 16 118 C17 144 34 164 64 168 C96 172 134 165 145 141 C153 122 149 94 128 78 C107 62 66 58 42 68 Z';
const FISSURE = 'M60 74 C72 92 76 118 66 150';
// A single blob silhouette reads as "organ, unspecified" rather than
// unmistakably liver, unlike Lungs.tsx's instantly-recognizable paired-lobe
// shape — the gallbladder (the one landmark most people would actually
// recognize) and a wider, filled fissure (rather than a thin stroke) close
// most of that gap without risking a from-scratch outline redraw.
const GALLBLADDER = 'M118 148 C126 146 134 152 134 162 C134 172 127 178 119 176 C112 174 110 164 112 156 C113 152 115 150 118 148 Z';
const GALL_COLOR = '#7A8B5E'; // real gallbladder reads olive-green against liver tissue

// Fixed, hand-tuned scatter — not a mirror pattern, so it reads as patchy
// fatty tissue rather than a printed texture.
const FAT_SPOTS: [number, number, number, number][] = [
  // [cx, cy, rx, ry]
  [50, 92, 8, 5], [78, 84, 7, 4.5], [100, 96, 9, 5.5], [122, 110, 7, 4.5],
  [40, 118, 7, 4.5], [62, 132, 8, 5], [90, 138, 7, 4], [116, 138, 6, 4],
  [70, 108, 6, 4], [132, 126, 6, 3.5],
];

export interface LiverProps {
  daysAlcoholFree: number;
  size?: number;
}

export function Liver({ daysAlcoholFree, size = 150 }: LiverProps) {
  const { palette } = useTheme();

  const vitalityAnim = useRef(new Animated.Value(0)).current;
  const fatAnim = useRef(new Animated.Value(1)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const c = computeAlcoholRecoveryChannels(daysAlcoholFree);
    const duration = 900;
    const easing = Easing.inOut(Easing.cubic);
    Animated.parallel([
      Animated.timing(vitalityAnim, { toValue: c.vitality, duration, easing, useNativeDriver: true }),
      Animated.timing(fatAnim, { toValue: 1 - c.clearProgress, duration, easing, useNativeDriver: true }),
      Animated.timing(glowAnim, { toValue: c.glow, duration, easing, useNativeDriver: true }),
    ]).start();
  }, [daysAlcoholFree, vitalityAnim, fatAnim, glowAnim]);

  // Idle: a slow, gentle pulse — same "always alive" idea as Lungs'
  // breathing loop, not tied to any specific real signal (there's no
  // alcohol-recovery equivalent of "breathing rate" to source honestly).
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 2000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 2000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const pulseScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] });

  return (
    <Animated.View style={{ transform: [{ scale: pulseScale }] }}>
      <Svg width={size} height={size} viewBox="0 0 160 180">
        <Defs>
          <RadialGradient id="liverGlowGrad" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={palette.accent} stopOpacity={0.55} />
            <Stop offset="100%" stopColor={palette.accent} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="liverUnhealthyGrad" cx="34%" cy="30%" r="80%">
            <Stop offset="0%" stopColor={UNHEALTHY_LIGHT} stopOpacity={1} />
            <Stop offset="100%" stopColor={UNHEALTHY} stopOpacity={1} />
          </RadialGradient>
          <RadialGradient id="liverHealthyGrad" cx="34%" cy="30%" r="80%">
            <Stop offset="0%" stopColor={HEALTHY_LIGHT} stopOpacity={1} />
            <Stop offset="100%" stopColor={HEALTHY} stopOpacity={1} />
          </RadialGradient>
        </Defs>

        <AnimatedEllipse cx={82} cy={116} rx={84} ry={80} fill="url(#liverGlowGrad)" opacity={glowAnim} />

        <Path d={LIVER_BODY} fill="url(#liverUnhealthyGrad)" />
        <AnimatedPath d={LIVER_BODY} fill="url(#liverHealthyGrad)" opacity={vitalityAnim} />

        {/* central fissure — the real anatomical line between the liver's lobes,
            widened to a filled groove rather than a thin stroke so it reads
            as a dimensional cut, not a scratch */}
        <Path d={FISSURE} stroke="#00000030" strokeWidth={5} fill="none" strokeLinecap="round" />
        <Path d={FISSURE} stroke="#00000018" strokeWidth={9} fill="none" strokeLinecap="round" />

        {/* soft upper-left sheen, for roundness rather than a flat fill */}
        <Ellipse cx={48} cy={92} rx={16} ry={12} fill="#FFFFFF" opacity={0.13} transform="rotate(-12 48 92)" />
        {/* right-lobe shading — a real liver's right lobe is visibly larger
            than the left, a cue the single-outline silhouette alone doesn't
            give */}
        <Ellipse cx={112} cy={122} rx={34} ry={40} fill="#000000" opacity={0.05} />

        {/* gallbladder — the one landmark most people actually recognize as
            "liver," tucked under the right lobe's edge per real anatomy */}
        <Path d={GALLBLADDER} fill={GALL_COLOR} opacity={0.85} />
        <Ellipse cx={121} cy={158} rx={4} ry={6} fill="#FFFFFF" opacity={0.2} />

        <AnimatedG opacity={fatAnim}>
          {FAT_SPOTS.map(([cx, cy, rx, ry], i) => (
            <Ellipse key={i} cx={cx} cy={cy} rx={rx} ry={ry} fill={FAT} fillOpacity={0.55} />
          ))}
        </AnimatedG>
      </Svg>
    </Animated.View>
  );
}
