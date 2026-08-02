// ============================================================================
// lib/MonthCalendar.tsx — the real month-view streak calendar from
// ORIGINAL.html's "Your streak" card: month header, S M T W T F S initials,
// a date number in every cell, streak days filled rose, today ringed.
// Replaces the old GitHub-style 365-day heatmap tile grid.
// ============================================================================

import React, { useMemo } from 'react';
import { View } from 'react-native';
import { Text } from './ui';
import { useTheme } from './ThemeProvider';
import { colors, typography } from './theme';
import { dayKey } from './useProfile';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function MonthCalendar({ streakDays }: { streakDays: Set<string> }) {
  const { palette } = useTheme();

  const { monthLabel, weeks, daysLeft, nextMonthLabel } = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const first = new Date(year, month, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: (Date | null)[] = [];
    for (let i = 0; i < startDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks: (Date | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

    const nextMonth = new Date(year, month + 1, 1);

    return {
      monthLabel: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      weeks,
      daysLeft: daysInMonth - now.getDate(),
      nextMonthLabel: nextMonth.toLocaleString('en-US', { month: 'long' }),
    };
  }, []);

  const todayStr = dayKey(new Date());

  return (
    // paddingRight clears the persistent crisis-access button fixed at the
    // screen's bottom-right — without it, the last (Saturday) column of any
    // 5-row month sits directly under the icon.
    <View style={{ paddingRight: 44 }}>
      <Text style={{ fontFamily: typography.sansSemiBold, fontSize: 13, fontWeight: '700', color: palette.text, marginBottom: 10 }}>
        {monthLabel}
      </Text>
      <View style={{ flexDirection: 'row', marginBottom: 6 }}>
        {WEEKDAYS.map((w, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 10, color: palette.textMuted, fontFamily: typography.mono }}>{w}</Text>
          </View>
        ))}
      </View>
      {weeks.map((week, wi) => (
        <View key={wi} style={{ flexDirection: 'row', marginBottom: 4 }}>
          {week.map((cell, di) => {
            if (!cell) return <View key={di} style={{ flex: 1, aspectRatio: 1 }} />;
            const key = dayKey(cell);
            const active = streakDays.has(key);
            const isToday = key === todayStr;
            const isPast = key < todayStr;
            const missed = isPast && !active;
            return (
              <View key={di} style={{ flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' }}>
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? colors.rose : 'transparent',
                    borderWidth: isToday ? 1.5 : 0,
                    borderColor: colors.roseDeep,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: active ? '700' : '500',
                      color: active ? '#fff' : missed ? palette.textMuted : palette.text,
                      textDecorationLine: missed ? 'line-through' : 'none',
                    }}
                  >
                    {cell.getDate()}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      ))}
      <Text style={{ fontSize: 11, fontFamily: typography.mono, color: palette.textMuted, marginTop: 6 }}>
        {daysLeft > 0
          ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left until ${nextMonthLabel}`
          : `${nextMonthLabel} starts tomorrow`}
      </Text>
    </View>
  );
}
