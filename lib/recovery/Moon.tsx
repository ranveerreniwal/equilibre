// ============================================================================
// lib/recovery/Moon.tsx — Technology's recovery visualization.
// ----------------------------------------------------------------------------
// Deliberately NOT a body-healing metaphor like Lungs.tsx/Liver.tsx — there
// is no organ whose recovery from "screen time" is documented on a real
// clock the way lungs/liver are (see lib/recovery/technologyTimeline.ts's
// header). Instead: a simple moon that clears from dull/cloudy to warm and
// calm, an under-moon "strain shadow" that fades (eye strain easing), and
// stars that appear (mood/loneliness improving) — three motifs mapped 1:1
// to three specific cited findings, not a generic "wellness glow."
//
// Same technique as Lungs.tsx/Liver.tsx: React Native's Animated API,
// opacity-crossfade for color (native-driver-safe), radial gradients for
// volume, eased (never linear) transitions whenever the real streak changes,
// plus a constant idle motion for "alive" that isn't itself data-driven.
// ============================================================================

import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, Ellipse, G, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from '../ThemeProvider';
import { computeTechnologyRecoveryChannels } from './technologyTimeline';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);
const AnimatedG = Animated.createAnimatedComponent(G);

const TIRED_LIGHT = '#B7C2D6';
const TIRED = '#8791A6';       // dull, cloudy-night grey-blue
const RESTED_LIGHT = '#FFEBB8';
const RESTED = '#F2C572';      // warm, clear moonlight gold
const STRAIN_SHADOW = '#4A3B66'; // under-moon "strain" shadow, eases away
const STAR = '#FFE9B0';

const STARS: [number, number, number][] = [
  [30, 50, 2.4], [128, 40, 2], [140, 84, 2.6], [24, 100, 2.1],
  [46, 30, 1.8], [116, 130, 2.2], [20, 140, 1.9],
];

export interface MoonProps {
  daysBelowAverage: number;
  size?: number;
}

export function Moon({ daysBelowAverage, size = 150 }: MoonProps) {
  const { palette } = useTheme();

  const restAnim = useRef(new Animated.Value(0)).current;
  const strainAnim = useRef(new Animated.Value(1)).current;
  const clarityAnim = useRef(new Animated.Value(0)).current;
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const c = computeTechnologyRecoveryChannels(daysBelowAverage);
    const duration = 900;
    const easing = Easing.inOut(Easing.cubic);
    Animated.parallel([
      Animated.timing(restAnim, { toValue: c.restEase, duration, easing, useNativeDriver: true }),
      Animated.timing(strainAnim, { toValue: 1 - c.eyeEase, duration, easing, useNativeDriver: true }),
      Animated.timing(clarityAnim, { toValue: c.clarityGlow, duration, easing, useNativeDriver: true }),
    ]).start();
  }, [daysBelowAverage, restAnim, strainAnim, clarityAnim]);

  // Idle: a slow vertical drift, like a moon easing through the sky — not
  // tied to any real signal, same "alive but not data" idle motion as
  // Lungs' breathing and Liver's pulse.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [drift]);

  const driftY = drift.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const starTwinkle = clarityAnim; // stars simply fade in with the clarity channel

  return (
    <Animated.View style={{ transform: [{ translateY: driftY }] }}>
      <Svg width={size} height={size} viewBox="0 0 160 180">
        <Defs>
          <RadialGradient id="moonGlowGrad" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={palette.accent} stopOpacity={0.5} />
            <Stop offset="100%" stopColor={palette.accent} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="moonTiredGrad" cx="36%" cy="30%" r="80%">
            <Stop offset="0%" stopColor={TIRED_LIGHT} stopOpacity={1} />
            <Stop offset="100%" stopColor={TIRED} stopOpacity={1} />
          </RadialGradient>
          <RadialGradient id="moonRestedGrad" cx="36%" cy="30%" r="80%">
            <Stop offset="0%" stopColor={RESTED_LIGHT} stopOpacity={1} />
            <Stop offset="100%" stopColor={RESTED} stopOpacity={1} />
          </RadialGradient>
        </Defs>

        <AnimatedEllipse cx={80} cy={92} rx={80} ry={80} fill="url(#moonGlowGrad)" opacity={clarityAnim} />

        <AnimatedG opacity={starTwinkle}>
          {STARS.map(([cx, cy, r], i) => <Circle key={i} cx={cx} cy={cy} r={r} fill={STAR} />)}
        </AnimatedG>

        <Circle cx={80} cy={92} r={46} fill="url(#moonTiredGrad)" />
        <AnimatedCircle cx={80} cy={92} r={46} fill="url(#moonRestedGrad)" opacity={restAnim} />

        {/* craters — fixed, decorative texture, not tied to any channel */}
        <Circle cx={64} cy={76} r={7} fill="#00000018" />
        <Circle cx={96} cy={100} r={9} fill="#00000014" />
        <Circle cx={70} cy={110} r={5} fill="#00000014" />

        {/* under-moon strain shadow — fades as digital eye strain eases */}
        <AnimatedEllipse cx={80} cy={134} rx={34} ry={10} fill={STRAIN_SHADOW} opacity={Animated.multiply(strainAnim, 0.5)} />
      </Svg>
    </Animated.View>
  );
}
