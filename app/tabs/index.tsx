// ============================================================================
// app/tabs/index.tsx — Home (ORIGINAL.html #s-home).
// ----------------------------------------------------------------------------
// "Bonjour, [name]." header + streak badge + avatar; "Today's balance" triple
// ring; "Your streak" real month calendar; five focus-area tiles; "Today's
// challenges" checklist (AsyncStorage); three bottom buttons.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet, RefreshControl, Alert } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, Tile, SectionLabel, Mini, Avatar, CheckItem, Button } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { Logo } from '../../lib/Logo';
import { MonthCalendar } from '../../lib/MonthCalendar';
import { BalanceRing } from '../../lib/BalanceRing';
import { useProfile } from '../../lib/useProfile';
import { useFeedback } from '../../lib/useFeedback';
import { supabase } from '../../lib/supabase';
import { useLocalState, todayKey, daysBetween } from '../../lib/localStore';
import {
  colors,
  typography,
} from '../../lib/theme';
import {
  CHALLENGES_KEY, DEFAULT_CHALLENGES, Challenge,
  MYGOALS_KEY, DEFAULT_MYGOALS, MyGoal,
  TOBACCO_KEY, DEFAULT_TOBACCO,
  ALCOHOL_KEY, DEFAULT_ALCOHOL,
  STUDY_KEY, DEFAULT_STUDY,
  SCREEN_KEY, DEFAULT_SCREEN,
  MIND_KEY, DEFAULT_MIND,
} from '../../lib/trackers';

// Per-area pools, matching ORIGINAL.html's structure (falls back to a
// per-area pool, not one flat generic list). Only areas the user selected in
// onboarding are drawn from.
const CHALLENGE_POOL: Record<string, string[]> = {
  tobacco: ['Note what triggered your last craving', 'Chew gum instead today', 'Text someone when you feel the urge', 'Set aside today\'s cigarette money'],
  alcohol: ['Order a mocktail tonight', 'Plan a drink-free day this week', 'Drink a glass of water first', 'Notice how you feel without a drink'],
  mind: ['Write down one thing you\'re grateful for', 'Take 10 deep breaths', 'Name one feeling you had today', 'Send a kind message to someone'],
  study: ['Do one 25-minute focus session', 'Tidy your desk for 5 minutes', 'Review today\'s notes for 10 minutes', 'Solve 5 practice questions'],
  screen: ['Take a 10-min screen break', 'Step outside for fresh air', 'Go to bed 20 min earlier', 'Put your phone away during a meal'],
};

const ALL_AREAS = ['tobacco', 'alcohol', 'mind', 'study', 'screen'];

function formatWeekday(): string {
  return new Date().toLocaleDateString('en-US', { weekday: 'long' });
}

export default function Home() {
  const { palette } = useTheme();
  const router = useRouter();
  const { profile, activeDays, loading, refresh } = useProfile();
  const { show, Feedback } = useFeedback();

  // "Done today" comes from a real checkins row, not a local flag — a full
  // 60-second check-in always sets `goal`, unlike the quick mood-only log
  // (logMood) which inserts goal: null. Re-checked on every focus so it
  // clears itself automatically after midnight.
  const [checkedInToday, setCheckedInToday] = useState(false);
  const loadCheckinStatus = useCallback(async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const { data } = await supabase
      .from('checkins')
      .select('id')
      .not('goal', 'is', null)
      .gte('created_at', start.toISOString())
      .limit(1);
    setCheckedInToday((data?.length ?? 0) > 0);
  }, []);
  useFocusEffect(useCallback(() => { loadCheckinStatus(); }, [loadCheckinStatus]));

  const [challenges, setChallenges] = useLocalState<Challenge[]>(CHALLENGES_KEY, DEFAULT_CHALLENGES);
  const [myGoals, setMyGoals] = useLocalState<MyGoal[]>(MYGOALS_KEY, DEFAULT_MYGOALS);
  const [tobacco] = useLocalState(TOBACCO_KEY, DEFAULT_TOBACCO);
  const [alcohol] = useLocalState(ALCOHOL_KEY, DEFAULT_ALCOHOL);
  const [study] = useLocalState(STUDY_KEY, DEFAULT_STUDY);
  const [screenState] = useLocalState(SCREEN_KEY, DEFAULT_SCREEN);
  const [mind] = useLocalState(MIND_KEY, DEFAULT_MIND);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // No 'friend' placeholder — better to briefly show "Bonjour." than to
  // flash a name that's about to be replaced by the real one.
  const name = profile?.displayName;
  const streak = profile?.streak ?? 0;
  // All 5 while onboarding data hasn't loaded yet, or if somehow empty —
  // never silently hide every tile.
  const selectedAreas = profile?.focusAreas?.length ? profile.focusAreas : ALL_AREAS;

  // ---- focus-area tile summaries -------------------------------------------
  const tobaccoDays = tobacco.quitDate ? Math.max(0, daysBetween(new Date(tobacco.quitDate), new Date())) : 0;
  const tobaccoProgress = Math.min(100, (tobaccoDays / 30) * 100);

  const weekFreeDays = Object.values(alcohol.weekLog).filter((v) => v === 'free').length;
  const alcoholProgress = Math.min(100, (weekFreeDays / 7) * 100);

  const studyDone = study.goals.filter((g) => g.done).length;
  const studyTotal = study.goals.length || 1;
  const studyProgress = (studyDone / studyTotal) * 100;

  const screenMinutesToday = screenState.logs[todayKey()] ?? 0;
  const screenProgress = Math.min(100, (screenMinutesToday / 240) * 100);

  const mindProgress = mind.lastMoodLabel ? 100 : 0;

  const progressByArea: Record<string, number> = {
    tobacco: tobaccoProgress, alcohol: alcoholProgress, study: studyProgress,
    mind: mindProgress, screen: 100 - screenProgress,
  };
  const activeProgress = selectedAreas.map((a) => progressByArea[a] ?? 0);
  const overallPct = activeProgress.length
    ? Math.round(activeProgress.reduce((a, b) => a + b, 0) / activeProgress.length)
    : 0;
  // Rings are three tiers layered around the same real number (not three
  // unrelated area metrics) so the visualization actually reflects the %
  // printed in its center.
  const ringOuter = overallPct;
  const ringMid = Math.max(0, Math.min(100, overallPct - 12));
  const ringInner = Math.max(0, Math.min(100, overallPct - 24));

  const CHALLENGE_XP = 15;
  const MIN_DWELL_MS = 2 * 60 * 1000; // 2 minutes — matches ORIGINAL.html

  function toggleChallenge(id: string) {
    const c = challenges.find((x) => x.id === id);
    if (!c) return;

    // Un-checking needs no friction.
    if (c.done) {
      setChallenges((prev) => prev.map((x) => (x.id === id ? { ...x, done: false } : x)));
      return;
    }

    // Anti-farming: must have sat on the list a couple minutes, and you have
    // to say what you actually did — no AI judgment needed for this to still
    // be a real speed bump against instant-tap-everything farming.
    const dwelledLongEnough = Date.now() - c.addedAt >= MIN_DWELL_MS;
    if (!dwelledLongEnough) {
      show('Give it a couple minutes before marking this done.', 'info');
      return;
    }
    Alert.prompt?.('What did you do?', c.text, async (text) => {
      if (!text?.trim()) return;
      setChallenges((prev) => prev.map((x) => (x.id === id ? { ...x, done: true } : x)));
      const { error } = await supabase.rpc('award_xp', { p_delta: CHALLENGE_XP, p_reason: 'challenge' });
      if (!error) { show(`+${CHALLENGE_XP} XP`, 'success'); refresh(); }
    });
  }
  function deleteChallenge(id: string) {
    setChallenges((prev) => prev.filter((c) => c.id !== id));
  }
  function generateAIChallenges() {
    // Non-AI fallback (no Anthropic key configured yet): pick from the
    // pools for the user's selected focus areas rather than calling out
    // anywhere.
    const pool = selectedAreas.flatMap((a) => CHALLENGE_POOL[a] ?? []);
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
    setChallenges(shuffled.map((text, i) => ({ id: `gen-${Date.now()}-${i}`, text, done: false, addedAt: Date.now() })));
  }
  function addChallengeManually() {
    Alert.prompt?.(
      'Add a challenge',
      'What do you want to add to today\'s list?',
      (text) => {
        if (!text?.trim()) return;
        setChallenges((prev) => [...prev, { id: `manual-${Date.now()}`, text: text.trim(), done: false, addedAt: Date.now() }]);
      },
    );
  }

  function addMyGoal() {
    // No Anthropic key configured yet, so "AI-tracked" is honest-but-manual
    // for now: you write the goal, there's no automatic progress detection.
    Alert.prompt?.('Add a goal', 'What are you working toward?', (text) => {
      if (!text?.trim()) return;
      setMyGoals((prev) => [...prev, { id: `goal-${Date.now()}`, text: text.trim() }]);
    });
  }
  function deleteMyGoal(id: string) {
    setMyGoals((prev) => prev.filter((g) => g.id !== id));
  }

  const allTiles = [
    { key: 'tobacco', icon: 'tobacco' as const, color: colors.catTobacco, name: 'Tobacco', sub: `${tobaccoDays} days free`, progress: tobaccoProgress, onPress: () => router.push('/tabs/tobacco') },
    { key: 'alcohol', icon: 'alcohol' as const, color: colors.catAlcohol, name: 'Alcohol', sub: `${weekFreeDays} free days`, progress: alcoholProgress, onPress: () => router.push('/tabs/alcohol') },
    { key: 'mind', icon: 'mind' as const, color: colors.catMind, name: 'Emotional wellbeing', sub: mind.lastMoodLabel ? `Feeling ${mind.lastMoodLabel}` : 'No mood logged yet', progress: mindProgress, onPress: () => router.push('/tabs/mind') },
    { key: 'study', icon: 'academics' as const, color: colors.catStudy, name: 'Academics', sub: `${studyDone}/${studyTotal} goals`, progress: studyProgress, onPress: () => router.push('/tabs/study') },
    { key: 'screen', icon: 'screen' as const, color: colors.catScreen, name: 'Technology', sub: `${screenMinutesToday} min today`, progress: screenProgress, onPress: () => router.push('/tabs/screen') },
  ];
  const visibleTiles = allTiles.filter((t) => selectedAreas.includes(t.key));

  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.wrap}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={palette.accent} />}
    >
      <Feedback />
      {/* Top bar */}
      <View style={styles.top}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Logo size={22} />
            <Text style={{ fontFamily: typography.serifMedium, fontSize: 26, color: palette.text }}>
              Bonjour{name ? `, ${name}` : ''}.
            </Text>
          </View>
          <Mini style={{ marginTop: 2 }}>{formatWeekday()}</Mini>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable
            onPress={() => router.push('/tabs/report')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.blush, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 }}
          >
            <Icon name="flame" size={16} color={colors.roseDeep} strokeWidth={1.9} />
            <Text style={{ fontWeight: '700', fontSize: 14, color: colors.roseDeep }}>{streak}</Text>
          </Pressable>
          <Avatar initial={name ? name.charAt(0).toUpperCase() : ''} onPress={() => router.push('/tabs/profile')} />
        </View>
      </View>

      {/* Today's balance */}
      <Card variant="tint" style={{ alignItems: 'center' }}>
        <Mini>Today's balance</Mini>
        <View style={{ marginVertical: 4 }}>
          <BalanceRing pct1={ringOuter} pct2={ringMid} pct3={ringInner} overallPct={overallPct} />
        </View>
        <Mini>Tap a focus area to check in</Mini>
      </Card>

      <SectionLabel>Your streak</SectionLabel>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 26, color: colors.roseDeep }}>{streak}</Text>
            <Mini>day streak</Mini>
          </View>
        </View>
        <MonthCalendar activeDays={activeDays} />
        <Mini style={{ marginTop: 8 }}>Each ringed day is today. Filled days are your streak. Keep it alive!</Mini>
        <Button
          title={checkedInToday ? "Today's check-in done ✓" : "Do today's 60-second check-in"}
          size="sm"
          onPress={() => router.push('/tabs/checkin')}
          disabled={checkedInToday}
          style={{ marginTop: 12 }}
        />
      </Card>

      <SectionLabel>Your focus areas</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {visibleTiles.map((t, i) => (
          <Tile
            key={t.key}
            icon={t.icon}
            color={t.color}
            name={t.name}
            sub={t.sub}
            progress={t.progress}
            onPress={t.onPress}
            wide={i === visibleTiles.length - 1 && visibleTiles.length % 2 === 1}
          />
        ))}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 20, marginBottom: 10 }}>
        <SectionLabel style={{ marginTop: 0, marginBottom: 0 }}>Your goals</SectionLabel>
        <View style={{ backgroundColor: colors.blush, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 }}>
          <Text style={{ fontSize: 9.5, color: colors.roseDeep, fontFamily: typography.sansSemiBold }}>AI-tracked</Text>
        </View>
      </View>
      <Card>
        {myGoals.length === 0 ? (
          <Mini style={{ paddingVertical: 4 }}>No goals yet — add one below.</Mini>
        ) : (
          myGoals.map((g) => (
            <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: palette.text }}>{g.text}</Text>
              <Pressable onPress={() => deleteMyGoal(g.id)} hitSlop={8}>
                <Text style={{ color: colors.mauveSoft, fontSize: 20, paddingHorizontal: 4 }}>×</Text>
              </Pressable>
            </View>
          ))
        )}
        <Button title="+ Add a goal" variant="ghost" size="sm" onPress={addMyGoal} style={{ marginTop: myGoals.length ? 6 : 0 }} />
      </Card>

      <SectionLabel>Today's challenges</SectionLabel>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 20 }}>
        {challenges.length === 0 ? (
          <Mini style={{ paddingVertical: 14 }}>No challenges yet — generate or add one below.</Mini>
        ) : (
          challenges.map((c) => (
            <CheckItem key={c.id} label={c.text} done={c.done} onToggle={() => toggleChallenge(c.id)} onDelete={() => deleteChallenge(c.id)} />
          ))
        )}
      </Card>
      <Button title="Generate today's challenges (AI)" icon="sparkle" onPress={generateAIChallenges} style={{ marginTop: 2 }} />
      <Button title="+ Add a challenge manually" variant="ghost" size="sm" onPress={addChallengeManually} style={{ marginTop: 8 }} />
      <Button title="View this week's report" variant="ghost" icon="trend" onPress={() => router.push('/tabs/report')} style={{ marginTop: 10 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
});
