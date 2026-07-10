// ============================================================================
// lib/BalanceRing.tsx — the "Today's balance" triple progress ring from
// ORIGINAL.html's #s-home (three concentric rings, one per balance tier,
// with the overall % and "balanced" label centered).
// ============================================================================

import React from 'react';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';
import { colors } from './theme';

function Ring({ r, pct, color }: { r: number; pct: number; color: string }) {
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return (
    <>
      <Circle cx={80} cy={80} r={r} fill="none" stroke="#fff" strokeWidth={9} />
      <Circle
        cx={80}
        cy={80}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={9}
        strokeLinecap="round"
        strokeDasharray={`${c} ${c}`}
        strokeDashoffset={offset}
        rotation={-90}
        origin="80,80"
      />
    </>
  );
}

export function BalanceRing({
  size = 210,
  pct1,
  pct2,
  pct3,
  overallPct,
}: {
  size?: number;
  pct1: number;
  pct2: number;
  pct3: number;
  overallPct: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 160 160">
      <Ring r={70} pct={pct1} color={colors.pink} />
      <Ring r={58} pct={pct2} color={colors.rose} />
      <Ring r={46} pct={pct3} color={colors.roseDeep} />
      <SvgText x={80} y={78} textAnchor="middle" fill={colors.ink} fontSize={24} fontWeight="600">
        {`${overallPct}%`}
      </SvgText>
      <SvgText x={80} y={96} textAnchor="middle" fill={colors.mauve} fontSize={8} letterSpacing={0.5}>
        balanced
      </SvgText>
    </Svg>
  );
}
