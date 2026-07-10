// ============================================================================
// app/tabs/badges.tsx — achievements with focus-area filter.
// ----------------------------------------------------------------------------
// Shows all badges, unlocked ones highlighted, with a filter chip row to view
// by focus area (Mindfulness, Consistency, Habits, Wellness, Social). Unlock
// status is derived live from real stats — nothing to fake or drift.
// ============================================================================

import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, View, Pressable, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button } from '../../lib/ui';
import { BADGES, FOCUS_LABELS, Focus, BadgeStats } from '../../lib/badges';
import { loadBadgeStats } from '../../lib/actions';

export default function Badges() {
  const { palette } = useTheme();
  const router = useRouter();
  const [filter, setFilter] = useState<Focus | 'all'>('all');
  const [stats, setStats] = useState<BadgeStats | null>(null);

  const load = useCallback(async () => {
    setStats(await loadBadgeStats());
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const visible = useMemo(
    () => BADGES.filter((b) => filter === 'all' || b.focus === filter),
    [filter],
  );
  const unlockedCount = useMemo(
    () => (stats ? BADGES.filter((b) => b.earned(stats)).length : 0),
    [stats],
  );

  const focuses: (Focus | 'all')[] = ['all', 'mindfulness', 'consistency', 'habits', 'wellness', 'social'];

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Text variant="title" style={{ marginBottom: 6 }}>Badges</Text>
      <Text variant="muted" style={{ marginBottom: 16 }}>
        {unlockedCount} of {BADGES.length} earned
      </Text>

      {/* Focus filter chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {focuses.map((f) => {
            const active = filter === f;
            return (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                style={{
                  paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5,
                  borderColor: active ? palette.accent : palette.border,
                  backgroundColor: active ? palette.accent : 'transparent',
                }}
              >
                <Text style={{ color: active ? palette.accentInk : palette.text, fontWeight: '600', fontSize: 13 }}>
                  {FOCUS_LABELS[f]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {/* Badge grid */}
      <View style={styles.grid}>
        {visible.map((b) => {
          const earned = stats ? b.earned(stats) : false;
          return (
            <View
              key={b.key}
              style={[
                styles.badge,
                {
                  backgroundColor: earned ? palette.accent : palette.surface,
                  borderColor: earned ? palette.accent : palette.border,
                  opacity: earned ? 1 : 0.55,
                },
              ]}
            >
              <Text style={{ fontSize: 30 }}>{b.glyph}</Text>
              <Text style={{
                fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 6,
                color: earned ? palette.accentInk : palette.text,
              }}>
                {b.name}
              </Text>
              {!earned && (
                <Text style={{ fontSize: 9, textAlign: 'center', marginTop: 2, color: palette.textMuted }}>
                  {b.hint}
                </Text>
              )}
            </View>
          );
        })}
      </View>

      <Button title="Back" variant="ghost" onPress={() => router.back()} style={{ marginTop: 16 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: {
    width: '30%', flexGrow: 1, alignItems: 'center',
    padding: 14, borderRadius: 14, borderWidth: 1, minHeight: 110, justifyContent: 'center',
  },
});
