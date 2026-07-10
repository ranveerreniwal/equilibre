// ============================================================================
// app/tabs/index.tsx — the Home screen.
// ----------------------------------------------------------------------------
// Top bar: "Bonjour, [name]" with the live weekday + date directly beneath it
// (recomputed every render), and the user's XP shown in the upper-right corner
// (spec requirement). Below: a streak stat, the 365-day heatmap, and quick
// actions that route to the wellness tools.
//
// All XP/streak values are READ from useProfile() — the client never computes
// them. We refresh on focus so returning from an action shows updated totals.
// ============================================================================

import React, { useCallback } from 'react';
import { View, ScrollView, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text } from '../../lib/ui';
import { Logo } from '../../lib/Logo';
import { Heatmap } from '../../lib/Heatmap';
import { useProfile } from '../../lib/useProfile';

function formatToday(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

interface Action { key: string; glyph: string; label: string; route: string; }
const ACTIONS: Action[] = [
  { key: 'checkin', glyph: '🌅', label: 'Check-in', route: '/tabs/checkin' },
  { key: 'mood',    glyph: '😊', label: 'Mood',     route: '/tabs/mood' },
  { key: 'breathe', glyph: '🫁', label: 'Breathe',  route: '/tabs/breathing' },
  { key: 'wins',    glyph: '🏆', label: 'Wins',     route: '/tabs/wins' },
  { key: 'values',  glyph: '🎯', label: 'Values',   route: '/tabs/values' },
  { key: 'letter',  glyph: '💌', label: 'Letter',   route: '/tabs/letter' },
  { key: 'badges',  glyph: '🏅', label: 'Badges',   route: '/tabs/badges' },
  { key: 'quotes',  glyph: '📖', label: 'Wisdom',   route: '/tabs/quotes' },
  { key: 'audio',   glyph: '🎧', label: 'Sounds',   route: '/tabs/audio' },
];

export default function Home() {
  const { palette } = useTheme();
  const router = useRouter();
  const { profile, activeDays, loading, refresh } = useProfile();

  // Refresh whenever Home regains focus (e.g. after logging a win).
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const name = profile?.displayName ?? 'Friend';
  const xp = profile?.xp ?? 0;
  const streak = profile?.streak ?? 0;

  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={{ padding: 20, paddingTop: 60, paddingBottom: 40 }}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={refresh} tintColor={palette.accent} />
      }
    >
      {/* Top bar: greeting + date on the left, XP pill on the right */}
      <View style={styles.topBar}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Logo size={28} />
            <Text variant="title">Bonjour, {name}</Text>
          </View>
          <Text variant="muted" style={{ marginTop: 4, fontSize: 13 }}>
            {formatToday()}
          </Text>
        </View>

        {/* XP — upper-right corner + settings */}
        <View style={{ alignItems: 'flex-end', gap: 8 }}>
          <View style={[styles.xpPill, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
            <Text style={{ color: palette.accent, fontWeight: '800', fontSize: 16 }}>{xp}</Text>
            <Text variant="muted" style={{ fontSize: 9, letterSpacing: 0.5 }}>XP</Text>
          </View>
          <Pressable onPress={() => router.push('/tabs/settings')} hitSlop={8}>
            <Text style={{ fontSize: 20 }}>⚙️</Text>
          </Pressable>
        </View>
      </View>

      {/* Streak card */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, marginTop: 20 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text variant="label">Current streak</Text>
            <Text style={{ fontSize: 28, fontWeight: '800', color: palette.text, marginTop: 2 }}>
              {streak} {streak === 1 ? 'day' : 'days'}
            </Text>
          </View>
          <Text style={{ fontSize: 40 }}>🔥</Text>
        </View>
      </View>

      {/* Heatmap */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, marginTop: 12 }]}>
        <Text variant="label" style={{ marginBottom: 10 }}>Your last year</Text>
        <Heatmap activeDays={activeDays} />
      </View>

      {/* Quick actions */}
      <Text variant="label" style={{ marginTop: 20, marginBottom: 10 }}>Quick actions</Text>
      <View style={styles.grid}>
        {ACTIONS.map((a) => (
          <Pressable
            key={a.key}
            onPress={() => router.push(a.route)}
            style={({ pressed }) => [
              styles.tile,
              {
                backgroundColor: pressed ? palette.surfaceAlt : palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <Text style={{ fontSize: 28 }}>{a.glyph}</Text>
            <Text style={{ fontWeight: '700', fontSize: 13, marginTop: 6, color: palette.text }}>
              {a.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'flex-start' },
  xpPill: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    minWidth: 56,
  },
  card: { borderWidth: 1, borderRadius: 16, padding: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    width: '30%',
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 18,
    borderWidth: 1,
    borderRadius: 14,
  },
});
