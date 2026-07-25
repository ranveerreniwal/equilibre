// ============================================================================
// lib/MoodTrend.tsx — a small line chart for the weekly report's "Mood this
// week" card. Équilibre's mood check-in stays the fast 5-icon tap it always
// was (that's the right UX for a daily habit) — this only adds the other
// half of Apple Health's State-of-Mind idea: a single tap is worth more seen
// as a trend than as an isolated number.
// ----------------------------------------------------------------------------
// Only days with a real logged mood get a point — gaps are gaps, never
// interpolated or padded, matching this app's "don't fabricate a pattern
// from too little data" rule elsewhere (report.tsx's pattern insights,
// Home's balance comparison).
// ============================================================================

import React from 'react';
import { View } from 'react-native';
import Svg, { Line, Polyline, Circle } from 'react-native-svg';
import { useTheme } from './ThemeProvider';
import { Text, Mini } from './ui';
import { colors } from './theme';

export interface MoodEntry { mood: number; created_at: string }

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function MoodTrend({
  entries,
  days = 14,
  width = 300,
  height = 84,
}: {
  entries: MoodEntry[];
  days?: number;
  width?: number;
  height?: number;
}) {
  const { palette } = useTheme();

  // One value per day (the day's average, if logged more than once), oldest
  // to newest, `null` where nothing was logged that day.
  const byDay = new Map<string, number[]>();
  for (const e of entries) {
    const k = dayKey(new Date(e.created_at));
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k)!.push(e.mood);
  }
  const series: (number | null)[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const vals = byDay.get(dayKey(d));
    series.push(vals ? vals.reduce((a, b) => a + b, 0) / vals.length : null);
  }

  const loggedCount = series.filter((v) => v != null).length;
  if (loggedCount < 2) {
    return (
      <Mini style={{ paddingVertical: 10 }}>
        Log your mood on a couple more days to see a trend here.
      </Mini>
    );
  }

  const padX = 6;
  const padY = 10;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const stepX = plotW / (days - 1);
  const yFor = (v: number) => padY + plotH * (1 - (v - 1) / 9); // mood is 1-10

  const points = series
    .map((v, i) => (v == null ? null : { x: padX + i * stepX, y: yFor(v), v }))
    .filter((p): p is { x: number; y: number; v: number } => p != null);

  // Only connect points that are actually adjacent-with-data as one
  // polyline each — a run broken by missing days shows as separate
  // segments, not a line jumping across the gap.
  const segments: { x: number; y: number }[][] = [];
  let current: { x: number; y: number }[] = [];
  series.forEach((v, i) => {
    if (v == null) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      current.push({ x: padX + i * stepX, y: yFor(v) });
    }
  });
  if (current.length) segments.push(current);

  const last = points[points.length - 1];

  return (
    <View>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line x1={padX} y1={yFor(5.5)} x2={width - padX} y2={yFor(5.5)} stroke={palette.border} strokeWidth={1} strokeDasharray="3 4" />
        {segments.map((seg, i) => (
          <Polyline
            key={i}
            points={seg.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={colors.rose}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {points.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={i === points.length - 1 ? 3.5 : 2} fill={colors.rose} opacity={i === points.length - 1 ? 1 : 0.55} />
        ))}
      </Svg>
      {last != null && (
        <Text style={{ position: 'absolute', right: 0, top: -2, fontSize: 11, fontWeight: '700', color: colors.roseDeep }}>
          {last.v.toFixed(1)}
        </Text>
      )}
    </View>
  );
}
