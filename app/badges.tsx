// ============================================================================
// app/badges.tsx — achievements with focus-area filter + detail popup.
// ----------------------------------------------------------------------------
// Shows all badges (ORIGINAL.html's exact 22-badge set, plus a small set of
// deliberate additions — see lib/badges.ts's header), unlocked ones highlighted,
// filterable by focus area. Tapping a badge opens a detail modal with exact
// progress ("4 / 7 days") and a progress bar — matching showBadgeInfo().
// ============================================================================

import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, View, Pressable, Modal, StyleSheet, ActivityIndicator, RefreshControl, Animated } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Button, Card, BackButton, Mini, usePressScale } from '../lib/ui';
import { BADGES, FOCUS_LABELS, Focus, BadgeDef, BadgeStats, SeasonalBadgeDef, currentSeasonalBadge, isEarned } from '../lib/badges';
import { loadFullBadgeStats } from '../lib/badgeStats';
import { getPersonalRecords, PersonalRecords } from '../lib/actions';
import { colors } from '../lib/theme';
import { CrisisAccess } from '../lib/CrisisAccess';
import { ScreenEnter } from '../lib/ScreenEnter';

export default function Badges() {
  const { palette } = useTheme();
  const router = useRouter();
  const [filter, setFilter] = useState<Focus | 'all'>('all');
  const [stats, setStats] = useState<BadgeStats | null>(null);
  const [records, setRecords] = useState<PersonalRecords | null>(null);
  const [detail, setDetail] = useState<BadgeDef | SeasonalBadgeDef | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const seasonal = useMemo(() => currentSeasonalBadge(), []);
  const seasonalScale = usePressScale();

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setLoading(true);
    setError(false);
    let failed = false;
    try {
      setStats(await loadFullBadgeStats());
    } catch (e) {
      console.error('[badges] loadFullBadgeStats failed', e);
      failed = true;
    }
    try {
      setRecords(await getPersonalRecords());
    } catch (e) {
      console.error('[badges] getPersonalRecords failed', e);
      failed = true;
    }
    setError(failed);
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const visible = useMemo(
    () => BADGES.filter((b) => filter === 'all' || b.focus === filter),
    [filter],
  );
  const unlockedCount = useMemo(
    () => (stats ? BADGES.filter((b) => isEarned(b, stats)).length : 0),
    [stats],
  );
  // Prestige is measured against the core 22 only — the rotating seasonal
  // set is a reward FOR reaching prestige, not one more thing needed to get
  // there (it always leaves something incomplete by design).
  const prestige = unlockedCount === BADGES.length;

  const focuses: (Focus | 'all')[] = ['all', 'tobacco', 'alcohol', 'mind', 'study', 'screen', ''];

  // Seasonal badges reset monthly and are never permanently recorded
  // server-side — only core badges (which have a `focus` field) get the
  // earned-once-keep-forever treatment.
  const detailEarned =
    detail && stats ? ('focus' in detail ? isEarned(detail, stats) : detail.earned(stats)) : false;

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.wrap}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(true)} tintColor={palette.accent} />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Badges</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>
        {unlockedCount} of {BADGES.length} earned
      </Text>

      {loading && (
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <ActivityIndicator color={palette.accent} />
        </View>
      )}

      {!loading && error && (
        <Card style={{ marginBottom: 16, alignItems: 'center' }}>
          <Text style={{ color: palette.text, fontSize: 13.5, textAlign: 'center', marginBottom: 10 }}>
            Couldn't load your badges and records.
          </Text>
          <Button title="Retry" variant="ghost" size="sm" onPress={load} />
        </Card>
      )}

      {prestige && (
        // Deliberately always ink/gold, not palette-driven — a fixed
        // "trophy case" moment, same "stays constant regardless of the
        // toggle" intent as Card's dark variant.
        <View style={[styles.prestigeBanner, { backgroundColor: colors.ink, borderColor: colors.gold }]}>
          <Text style={{ fontSize: 26 }}>🌟</Text>
          <Text style={{ fontWeight: '800', fontSize: 16, color: colors.gold, marginTop: 4 }}>Mastery achieved</Text>
          <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 12, marginTop: 2, textAlign: 'center' }}>
            Every badge earned. New seasonal badges below.
          </Text>
        </View>
      )}

      {/* Personal records — your own bests, distinct from the fixed badges
          below (same milestone for everyone). Always visible, never earned
          or locked, since there's nothing to "unlock" about your own past. */}
      <Text variant="muted" style={{ marginBottom: 8 }}>Personal records</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
        <Card style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: 22 }}>🔥</Text>
          <Text style={{ fontWeight: '800', fontSize: 22, color: palette.text, marginTop: 4 }}>
            {records ? records.longestStreakEver : '—'}
          </Text>
          <Mini style={{ textAlign: 'center', marginTop: 2 }}>Longest streak ever</Mini>
        </Card>
        <Card style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: 22 }}>🗓️</Text>
          <Text style={{ fontWeight: '800', fontSize: 22, color: palette.text, marginTop: 4 }}>
            {records ? records.bestMonthCheckins : '—'}
          </Text>
          <Mini style={{ textAlign: 'center', marginTop: 2 }}>Best month, check-ins</Mini>
        </Card>
      </View>
      {/* Expanded, gamification-coherence review Aug 2026 — Personal Records
          previously only covered the two above; these three read the same
          server-side ledgers everything else already writes to (XP, Petals,
          community posts), so no new tracking exists just for this row. */}
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
        <Card style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: 22 }}>🌸</Text>
          <Text style={{ fontWeight: '800', fontSize: 22, color: palette.text, marginTop: 4 }}>
            {records ? records.bestWeekPetals : '—'}
          </Text>
          <Mini style={{ textAlign: 'center', marginTop: 2 }}>Best week, Petals</Mini>
        </Card>
        <Card style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: 22 }}>✦</Text>
          <Text style={{ fontWeight: '800', fontSize: 22, color: palette.text, marginTop: 4 }}>
            {records ? records.bestDayXp : '—'}
          </Text>
          <Mini style={{ textAlign: 'center', marginTop: 2 }}>Best day, XP</Mini>
        </Card>
        <Card style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: 22 }}>💬</Text>
          <Text style={{ fontWeight: '800', fontSize: 22, color: palette.text, marginTop: 4 }}>
            {records ? records.longestPostingStreak : '—'}
          </Text>
          <Mini style={{ textAlign: 'center', marginTop: 2 }}>Longest posting streak</Mini>
        </Card>
      </View>

      <Text variant="muted" style={{ marginBottom: 8 }}>Awards</Text>
      {/* Focus filter chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {focuses.map((f) => (
            <FocusFilterPill key={f || 'general'} label={FOCUS_LABELS[f]} active={filter === f} onPress={() => setFilter(f)} />
          ))}
        </View>
      </ScrollView>

      {/* Badge grid */}
      <View style={styles.grid}>
        {visible.map((b) => (
          <BadgeGridItem
            key={b.key}
            badge={b}
            earned={stats ? isEarned(b, stats) : false}
            prestige={prestige}
            onPress={() => setDetail(b)}
          />
        ))}
      </View>

      {prestige && stats && (filter === 'all') && (
        <>
          <Text variant="muted" style={{ marginTop: 18, marginBottom: 8 }}>This month's seasonal badge</Text>
          <Pressable
            onPress={() => setDetail(seasonal)}
            onPressIn={seasonalScale.onPressIn}
            onPressOut={seasonalScale.onPressOut}
          >
            <Animated.View
              style={[
                styles.seasonalBadge,
                {
                  backgroundColor: seasonal.earned(stats) ? colors.gold : palette.surface,
                  borderColor: colors.gold,
                },
                { transform: [{ scale: seasonalScale.scale }] },
              ]}
            >
              <Text style={{ fontSize: 26 }}>{seasonal.glyph}</Text>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={{ fontWeight: '700', color: seasonal.earned(stats) ? palette.accentInk : palette.text }}>
                  {seasonal.name}
                </Text>
                <Text style={{
                  fontSize: 12, marginTop: 2,
                  color: seasonal.earned(stats) ? 'rgba(0,0,0,0.6)' : palette.textMuted,
                }}>
                  {Math.min(seasonal.progress(stats), seasonal.target)} / {seasonal.target} — resets next month
                </Text>
              </View>
            </Animated.View>
          </Pressable>
        </>
      )}

      <Modal visible={!!detail} transparent animationType="fade" onRequestClose={() => setDetail(null)}>
        <Pressable style={styles.modalBg} onPress={() => setDetail(null)}>
          <Pressable onPress={() => {}} style={{ width: '100%', maxWidth: 380 }}>
            {detail && stats && (
              <Card style={{ marginBottom: 0 }}>
                <Text style={{ fontSize: 30, textAlign: 'center' }}>{detail.glyph}</Text>
                <Text variant="title" style={{ textAlign: 'center', marginTop: 6, fontSize: 20 }}>{detail.name}</Text>
                <Text style={{ fontSize: 13, color: palette.textMuted, textAlign: 'center', marginTop: 8, lineHeight: 19 }}>
                  {detail.how}
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: detailEarned ? palette.good : palette.text, textAlign: 'center', marginTop: 12 }}>
                  {detailEarned ? 'Earned ✅' : 'Not earned yet'}
                </Text>
                <Text variant="muted" style={{ textAlign: 'center', marginTop: 4, fontSize: 12 }}>
                  {Math.min(detail.progress(stats), detail.target)} / {detail.target}
                </Text>
                <View style={{ height: 8, backgroundColor: palette.surfaceAlt, borderRadius: 8, marginTop: 10, overflow: 'hidden' }}>
                  <View style={{
                    width: `${Math.min(100, Math.round((detail.progress(stats) / detail.target) * 100))}%`,
                    height: '100%', backgroundColor: palette.accent, borderRadius: 8,
                  }} />
                </View>
                <Button title="Close" variant="ghost" size="sm" onPress={() => setDetail(null)} style={{ marginTop: 16 }} />
              </Card>
            )}
          </Pressable>
        </Pressable>
        <CrisisAccess />
      </Modal>
    </ScrollView>
    </ScreenEnter>
  );
}

// FocusFilterPill / BadgeGridItem — extracted out of their respective
// .map() calls above so each pill/tile gets its own usePressScale()
// instance (a single shared scale value would animate every pill/tile in
// the list together on any one tap).
function FocusFilterPill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} accessibilityRole="button" accessibilityState={{ selected: active }}>
      <Animated.View
        style={{
          paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5,
          borderColor: active ? palette.accent : palette.border,
          backgroundColor: active ? palette.accent : 'transparent',
          transform: [{ scale }],
        }}
      >
        <Text style={{ color: active ? palette.accentInk : palette.text, fontWeight: '600', fontSize: 13 }}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

// styles.badge's width:'30%'/flexGrow:1 govern this tile's place in the
// flexWrap grid — kept on the Pressable itself (the real layout box), same
// reasoning as Button's fullWidth/web box-sizing comment in lib/ui.tsx.
// Only the visual styling (colors, opacity) and the transform move to the
// inner Animated.View.
function BadgeGridItem({
  badge,
  earned,
  prestige,
  onPress,
}: {
  badge: BadgeDef;
  earned: boolean;
  prestige: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="button"
      accessibilityLabel={`${badge.name}${earned ? ', earned' : ', not earned yet'}`}
      style={styles.badge}
    >
      <Animated.View
        style={{
          flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', padding: 14,
          backgroundColor: earned ? (prestige ? colors.gold : palette.accent) : palette.surface,
          borderColor: earned ? (prestige ? colors.gold : palette.accent) : palette.border,
          borderWidth: 1, borderRadius: 14,
          opacity: earned ? 1 : 0.55,
          transform: [{ scale }],
        }}
      >
        <Text style={{ fontSize: 30 }}>{badge.glyph}</Text>
        <Text style={{
          fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 6,
          color: earned ? palette.accentInk : palette.text,
        }}>
          {badge.name}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Extra clearance vs. this app's usual 110 — the floating support button
  // sits fixed over the bottom-right of the screen, and the badge grid's
  // 3-column layout reaches that same corner; without this, the last row
  // can rest permanently hidden behind the button instead of just being
  // briefly passed under it while scrolling.
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 150 },
  prestigeBanner: { alignItems: 'center', borderRadius: 18, borderWidth: 1.5, padding: 16, marginBottom: 16 },
  seasonalBadge: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1.5, padding: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  // Sizing only — governs this tile's place in the flexWrap grid. Visual
  // styling (border, radius, padding, colors) now lives on BadgeGridItem's
  // inner Animated.View alongside the press-scale transform.
  badge: { width: '30%', flexGrow: 1, minHeight: 100 },
  modalBg: { flex: 1, backgroundColor: 'rgba(26,14,20,.5)', alignItems: 'center', justifyContent: 'center', padding: 24 },
});
