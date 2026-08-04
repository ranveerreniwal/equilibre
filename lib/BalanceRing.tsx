// ============================================================================
// lib/BalanceRing.tsx — the "Today's balance" ring from ORIGINAL.html's
// #s-home. Originally three fixed concentric rings layered around one
// overall number; now one real ring per active focus area (3-5, whatever
// the user actually selected), each in that area's own tile color, with the
// center % as the honest average of exactly what's drawn.
// ============================================================================

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from './ThemeProvider';
import { typography } from './theme';

function Ring({ r, pct, color, strokeWidth, trackColor }: { r: number; pct: number; color: string; strokeWidth: number; trackColor: string }) {
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return (
    <>
      <Circle cx={80} cy={80} r={r} fill="none" stroke={trackColor} strokeWidth={strokeWidth} />
      <Circle
        cx={80}
        cy={80}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={`${c} ${c}`}
        strokeDashoffset={offset}
        rotation={-90}
        origin="80,80"
      />
    </>
  );
}

// Outer radius is fixed (matches the original outer tier); the step between
// rings and the stroke width both shrink a little as more rings need to fit,
// so 5 rings stay legible instead of crowding the center label.
function ringLayout(count: number): { radii: number[]; strokeWidth: number } {
  const outer = 70;
  if (count <= 1) return { radii: [outer], strokeWidth: 9 };
  if (count <= 3) return { radii: Array.from({ length: count }, (_, i) => outer - i * 12), strokeWidth: 9 };
  if (count === 4) return { radii: Array.from({ length: count }, (_, i) => outer - i * 12), strokeWidth: 8 };
  return { radii: Array.from({ length: count }, (_, i) => outer - i * 10), strokeWidth: 7 }; // 5
}

// MiniRing — a small single-value ring in a caller-supplied color, used for
// Home's per-focus-area progress badges (lib/ui.tsx's Tile). Not part of
// ORIGINAL.html's own tile design (which uses a flat horizontal bar in a
// single accent color) — this is an intentional addition on top of it, so
// each area's real % is visible in that area's own brand color at a glance,
// not just as a same-colored bar length.
export function MiniRing({
  size = 30,
  strokeWidth = 3.5,
  pct,
  color,
  trackColor,
}: {
  size?: number;
  strokeWidth?: number;
  pct: number;
  color: string;
  trackColor?: string;
}) {
  const { palette } = useTheme();
  const track = trackColor ?? palette.surface;
  const r = (size - strokeWidth) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle cx={cx} cy={cy} r={r} fill="none" stroke={track} strokeWidth={strokeWidth} />
      <Circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={`${c} ${c}`}
        strokeDashoffset={offset}
        rotation={-90}
        origin={`${cx},${cy}`}
      />
    </Svg>
  );
}

export function BalanceRing({
  size = 210,
  areas,
  overallPct,
  empty = false,
}: {
  size?: number;
  areas: { pct: number; color: string }[];
  overallPct: number;
  // Beta feedback: a brand-new user's very first Home visit showed a bare
  // "0% balanced" — a numeric failure reading in the same breath as
  // onboarding's "your plan is ready." `empty` swaps the center label for
  // neutral, inviting copy instead; the ring tracks themselves render fine
  // either way (an all-empty ring just reads as "not started," not as a
  // number). Caller decides when this applies (app/tabs/index.tsx: no
  // balance history yet AND no area has any real progress) — as soon as any
  // real signal exists, even on day 1, the normal percentage takes over.
  empty?: boolean;
}) {
  const { palette } = useTheme();
  const { radii, strokeWidth } = ringLayout(areas.length);
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 160 160">
        {areas.map((a, i) => (
          <Ring key={i} r={radii[i]} pct={a.pct} color={a.color} strokeWidth={strokeWidth} trackColor={palette.surface} />
        ))}
      </Svg>
      {/* Centered on the ring stack's true midpoint via absolute fill +
          flexbox, not hardcoded SVG text coordinates — stays dead-center
          regardless of ring count, since the ring stack's own bounding box
          never moves, only how many strokes are drawn inside it. */}
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 }}>
          {empty ? (
            <>
              <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 16, color: palette.text, textAlign: 'center' }}>
                Let's begin
              </Text>
              <Text style={{ fontFamily: typography.mono, fontSize: 8, letterSpacing: 0.5, color: palette.textMuted, marginTop: 4, textAlign: 'center' }}>
                today's the day
              </Text>
            </>
          ) : (
            <>
              <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 24, color: palette.text }}>
                {`${overallPct}%`}
              </Text>
              <Text style={{ fontFamily: typography.mono, fontSize: 8, letterSpacing: 0.5, color: palette.textMuted, marginTop: 2 }}>
                balanced
              </Text>
            </>
          )}
        </View>
      </View>
    </View>
  );
}
