// ============================================================================
// lib/Heatmap.tsx — a 365-day GitHub-style activity grid.
// ----------------------------------------------------------------------------
// Renders the last 53 weeks as columns of 7 day-cells. A day is "active" if its
// 'YYYY-MM-DD' key is in the provided set. Colour intensity is binary for now
// (active / inactive) but the structure supports graded intensity later.
//
// Layout: weeks are columns (like GitHub). We compute the grid starting from the
// Sunday on/least before (today - 364 days) so columns align to weeks.
// ============================================================================

import React, { useMemo } from 'react';
import { View, ScrollView, Text } from 'react-native';
import { useTheme } from './ThemeProvider';
import { dayKey } from './useProfile';

const CELL = 11;      // cell size in px
const GAP = 3;        // gap between cells
const WEEKS = 53;

export function Heatmap({ activeDays }: { activeDays: Set<string> }) {
  const { palette } = useTheme();

  // Build a WEEKS x 7 matrix of Date objects, ending today.
  const { columns, monthLabels } = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Find the most recent Saturday (end of the last column) so the grid ends
    // on a full week boundary that includes today.
    const end = new Date(today);
    end.setDate(end.getDate() + (6 - end.getDay())); // Saturday of this week

    const cols: Date[][] = [];
    const labels: { col: number; label: string }[] = [];
    let lastMonth = -1;

    for (let w = WEEKS - 1; w >= 0; w--) {
      const week: Date[] = [];
      for (let d = 0; d < 7; d++) {
        const cell = new Date(end);
        cell.setDate(end.getDate() - (w * 7) + (d - 6));
        week.push(cell);
      }
      const colIndex = WEEKS - 1 - w;
      // Label a column when its first cell starts a new month.
      const m = week[0].getMonth();
      if (m !== lastMonth) {
        labels.push({ col: colIndex, label: week[0].toLocaleString('en-US', { month: 'short' }) });
        lastMonth = m;
      }
      cols.push(week);
    }
    return { columns: cols, monthLabels: labels };
  }, []);

  const today = new Date();

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          {/* Month labels row */}
          <View style={{ flexDirection: 'row', marginBottom: 4, height: 14 }}>
            {columns.map((_, colIndex) => {
              const label = monthLabels.find((l) => l.col === colIndex);
              return (
                <View key={colIndex} style={{ width: CELL + GAP }}>
                  {label ? (
                    <Text style={{ fontSize: 9, color: palette.textMuted }}>{label.label}</Text>
                  ) : null}
                </View>
              );
            })}
          </View>

          {/* Week columns */}
          <View style={{ flexDirection: 'row' }}>
            {columns.map((week, colIndex) => (
              <View key={colIndex} style={{ marginRight: GAP }}>
                {week.map((cell, rowIndex) => {
                  const key = dayKey(cell);
                  const isActive = activeDays.has(key);
                  const isFuture = cell > today;
                  return (
                    <View
                      key={rowIndex}
                      style={{
                        width: CELL,
                        height: CELL,
                        marginBottom: GAP,
                        borderRadius: 2,
                        backgroundColor: isFuture
                          ? 'transparent'
                          : isActive
                          ? palette.accent
                          : palette.surfaceAlt,
                        borderWidth: isActive ? 0 : 1,
                        borderColor: palette.border,
                      }}
                    />
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* Legend */}
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 }}>
        <Text style={{ fontSize: 10, color: palette.textMuted }}>Less</Text>
        <View style={{ width: CELL, height: CELL, borderRadius: 2, backgroundColor: palette.surfaceAlt, borderWidth: 1, borderColor: palette.border }} />
        <View style={{ width: CELL, height: CELL, borderRadius: 2, backgroundColor: palette.accent }} />
        <Text style={{ fontSize: 10, color: palette.textMuted }}>More</Text>
      </View>
    </View>
  );
}
