// ============================================================================
// app/tabs/index.tsx — Home (ORIGINAL.html #s-home).
// ----------------------------------------------------------------------------
// "Bonjour, [name]." header + streak badge + avatar; "Today's balance" triple
// ring; "Your streak" real month calendar; five focus-area tiles; "Today's
// challenges" checklist (AsyncStorage); three bottom buttons.
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet, RefreshControl, Animated } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, Tile, SectionLabel, Mini, Avatar, CheckItem, Button, usePressScale } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { AnimatedFlame } from '../../lib/AnimatedFlame';
import { Logo } from '../../lib/Logo';
import { MonthCalendar } from '../../lib/MonthCalendar';
import { BalanceRing } from '../../lib/BalanceRing';
import { useProfile } from '../../lib/useProfile';
import { useFeedback } from '../../lib/useFeedback';
import { usePrompt } from '../../lib/usePrompt';
import { supabase } from '../../lib/supabase';
import { useLocalState, todayKey, daysBetween } from '../../lib/localStore';
import { enqueueChallenge } from '../../lib/offlineQueue';
import { isOffline } from '../../lib/offlineStatus';
import {
  ChallengeRow, listTodayChallenges, addManualChallenge, generateChallenges,
  challengeGenerationsRemaining, completeChallenge, deletePendingChallenge,
  ensureDailyObservableChallenge, listRecentChallenges, listRecentMoods,
  repairStreak, getCommunityPulseToday,
} from '../../lib/actions';
import { pickRelevantWin } from '../../lib/pastWins';
import { listMyPets } from '../../lib/petSystem/petStore';
import {
  DifficultyTier, computeDifficultyTier, completionRateFromChallenges,
  moodAverageFromEntries, recentTobaccoRelapse, recentAlcoholSlip,
} from '../../lib/adaptiveDifficulty';
import { currentTimeBand } from '../../lib/timeOfDay';
import {
  colors,
  typography,
} from '../../lib/theme';
import {
  MYGOALS_KEY, DEFAULT_MYGOALS, MyGoal,
  TOBACCO_KEY, DEFAULT_TOBACCO,
  ALCOHOL_KEY, DEFAULT_ALCOHOL,
  VAPE_KEY, DEFAULT_VAPE,
  STUDY_KEY, DEFAULT_STUDY,
  SCREEN_KEY, DEFAULT_SCREEN,
  MIND_KEY, DEFAULT_MIND,
  TONE_KEY, DEFAULT_TONE,
  ONBOARDING_CONTEXT_KEY, DEFAULT_ONBOARDING_CONTEXT,
  BALANCE_HISTORY_KEY, DEFAULT_BALANCE_HISTORY,
  SERENDIPITY_KEY, DEFAULT_SERENDIPITY,
} from '../../lib/trackers';
import { scheduleStreakNudge } from '../../lib/notifications';
import { getInventory } from '../../lib/pet';
import { toneText } from '../../lib/tone';
import { useTaskVerification } from '../../lib/useTaskVerification';
import { ScreenEnter } from '../../lib/ScreenEnter';

const KIND_HINT: Record<string, string> = {
  journal: 'This completes automatically when you write a journal entry.',
  mood: 'This completes automatically when you log your mood.',
  breathe: 'This completes automatically when you do a breathing exercise.',
  win: 'This completes automatically when you log a win.',
};

// Per-area pools, matching ORIGINAL.html's structure (falls back to a
// per-area pool, not one flat generic list). Only areas the user selected in
// onboarding are drawn from. Each area has three difficulty tiers — which
// one gets drawn from is decided by lib/adaptiveDifficulty.ts from the
// user's real streak/completion-rate/mood/relapse data, not randomly.
// "standard" is exactly the original single-tier pool, unchanged.
// Exported so app/onboarding.tsx's day-1 challenge seeding can draw from the
// exact same pool instead of a second, driftable copy.
export interface ChallengeItem { text: string; avoidLateNight?: boolean }
export const CHALLENGE_POOL: Record<string, Record<DifficultyTier, ChallengeItem[]>> = {
  tobacco: {
    gentle: [{ text: 'Notice one moment today you didn\'t reach for a cigarette' }, { text: 'Take 3 slow breaths when you think about smoking' }, { text: 'Text someone just to say hi' }],
    standard: [{ text: 'Note what triggered your last craving' }, { text: 'Chew gum instead today' }, { text: 'Text someone when you feel the urge' }, { text: 'Set aside today\'s cigarette money' }],
    challenging: [{ text: 'Go the full day with zero nicotine substitute — no gum, no patch' }, { text: 'Write out your hardest trigger and a specific plan for it' }, { text: 'Revisit your trigger locations list and add one you missed' }],
  },
  alcohol: {
    gentle: [{ text: 'Notice how you feel before you\'d usually have a drink' }, { text: 'Keep a glass of water nearby tonight' }, { text: 'Text a friend instead of pouring a drink' }],
    standard: [{ text: 'Order a mocktail tonight' }, { text: 'Plan a drink-free day this week' }, { text: 'Drink a glass of water first' }, { text: 'Notice how you feel without a drink' }],
    challenging: [{ text: 'Plan and commit to a full drink-free week' }, { text: 'Turn down a specific invitation where you know you\'d usually drink' }, { text: 'Write out what you\'d say to a friend who offers you a drink' }],
  },
  // Not in ORIGINAL.html — vaping's own pool, distinct from tobacco's.
  vaping: {
    gentle: [{ text: 'Notice one moment today you didn\'t reach for your vape' }, { text: 'Take 3 slow breaths when you think about vaping' }, { text: 'Text someone just to say hi' }],
    standard: [{ text: 'Note what triggered your last craving' }, { text: 'Chew gum instead today' }, { text: 'Text someone when you feel the urge' }, { text: 'Set aside today\'s pod money' }],
    challenging: [{ text: 'Go the full day with zero nicotine substitute — no gum, no patch' }, { text: 'Write out your hardest trigger and a specific plan for it' }, { text: 'Give your vape to someone else to hold for the day' }],
  },
  mind: {
    gentle: [{ text: 'Name one feeling you have right now, no judgment' }, { text: 'Sit quietly for 2 minutes' }, { text: 'Write just one sentence about your day' }],
    standard: [{ text: 'Write down one thing you\'re grateful for' }, { text: 'Take 10 deep breaths' }, { text: 'Name one feeling you had today' }, { text: 'Send a kind message to someone' }],
    challenging: [{ text: 'Write a full journal entry about something you\'ve been avoiding' }, { text: 'Do a breathing exercise and a grounding exercise back to back' }, { text: 'Reach out to someone you\'ve been meaning to reconnect with' }],
  },
  study: {
    gentle: [{ text: 'Open your notes for 5 minutes, no pressure to finish anything' }, { text: 'Tidy just your desk for 5 minutes' }, { text: 'Pick tomorrow\'s first study topic' }],
    standard: [{ text: 'Do one 25-minute focus session' }, { text: 'Tidy your desk for 5 minutes' }, { text: 'Review today\'s notes for 10 minutes' }, { text: 'Solve 5 practice questions' }],
    challenging: [{ text: 'Do two full 25-minute focus sessions back to back' }, { text: 'Solve 15 practice questions' }, { text: 'Teach today\'s topic out loud, like a lesson' }],
  },
  screen: {
    gentle: [{ text: 'Put your phone in another room for 10 minutes' }, { text: 'Notice one moment you reached for your phone out of habit' }, { text: 'Take 3 slow breaths before opening a screen' }],
    standard: [{ text: 'Take a 10-min screen break' }, { text: 'Step outside for fresh air', avoidLateNight: true }, { text: 'Go to bed 20 min earlier' }, { text: 'Put your phone away during a meal' }],
    challenging: [{ text: 'Go a full hour with your phone in another room' }, { text: 'No screens for the first 30 minutes after waking up', avoidLateNight: true }, { text: 'Turn off notifications for one app all day' }],
  },
};

const ALL_AREAS = ['tobacco', 'alcohol', 'vaping', 'mind', 'study', 'screen'];

function formatWeekday(): string {
  return new Date().toLocaleDateString('en-US', { weekday: 'long' });
}

function last7Days(): string[] {
  const out: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

export default function Home() {
  const { palette } = useTheme();
  const router = useRouter();
  const { profile, streakDays, loading, refresh } = useProfile();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const streakBadgeScale = usePressScale();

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

  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [genRemaining, setGenRemaining] = useState<number | null>(null);
  const { verify, TaskVerificationModal } = useTaskVerification();
  const loadChallenges = useCallback(async () => {
    await ensureDailyObservableChallenge();
    const [list, remaining] = await Promise.all([listTodayChallenges(), challengeGenerationsRemaining()]);
    if (list.ok) setChallenges(list.data);
    setGenRemaining(remaining);
  }, []);
  useFocusEffect(useCallback(() => { loadChallenges(); }, [loadChallenges]));

  const [myGoals, setMyGoals] = useLocalState<MyGoal[]>(MYGOALS_KEY, DEFAULT_MYGOALS);
  const [tobacco] = useLocalState(TOBACCO_KEY, DEFAULT_TOBACCO);
  const [alcohol] = useLocalState(ALCOHOL_KEY, DEFAULT_ALCOHOL);
  const [vape] = useLocalState(VAPE_KEY, DEFAULT_VAPE);
  const [study] = useLocalState(STUDY_KEY, DEFAULT_STUDY);
  const [screenState] = useLocalState(SCREEN_KEY, DEFAULT_SCREEN);
  const [mind] = useLocalState(MIND_KEY, DEFAULT_MIND);
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);
  const [onboardingContext] = useLocalState(ONBOARDING_CONTEXT_KEY, DEFAULT_ONBOARDING_CONTEXT);
  const [balanceHistory, setBalanceHistory] = useLocalState(BALANCE_HISTORY_KEY, DEFAULT_BALANCE_HISTORY);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // Shown as a small chip next to the streak badge so a bought freeze isn't
  // invisible until the day it's actually consumed.
  const [freezesOwned, setFreezesOwned] = useState(0);
  useFocusEffect(useCallback(() => {
    getInventory().then((inv) => setFreezesOwned(inv['streak_freeze'] ?? 0));
  }, []));

  // ---- Ambient Social Proof (beta-testing UX pass, Aug 2026) ----------------
  // A quiet, real cross-user count — null (hidden entirely) until it loads,
  // and stays hidden forever if the RPC isn't there yet (migration 0081 not
  // applied) or returns an error. Never a fabricated number.
  const [communityPulse, setCommunityPulse] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    getCommunityPulseToday().then(setCommunityPulse);
  }, []));

  // ---- Serendipitous Discovery (beta-testing UX pass, Aug 2026) -------------
  // An occasional, real surprise — either a genuine past win pulled from the
  // user's own wins jar, or a low-stress companion moment naming their real
  // active pet. Never fabricated content, never a currency/XP grant (that
  // would reopen exactly the "free reward, no real proof" gap migration
  // 0069's own header explains this app has been deliberately hardened
  // against) — purely a warm, dismissible line. Rolls at most once per
  // calendar day (SERENDIPITY_KEY), so refocusing the tab repeatedly in one
  // day never re-rolls or re-shows it.
  const [serendipity, setSerendipityState] = useLocalState(SERENDIPITY_KEY, DEFAULT_SERENDIPITY);
  const [surpriseCard, setSurpriseCard] = useState<{ text: string } | null>(null);
  useFocusEffect(useCallback(() => {
    const today = todayKey();
    if (serendipity.lastShownDay === today) return;
    setSerendipityState({ lastShownDay: today });
    // Roughly 1-in-3 days get a surprise — "occasionally," not every day,
    // per the design brief; the other 2-in-3 just quietly roll past with
    // nothing shown (lastShownDay is still recorded so it doesn't re-roll
    // later today).
    if (Math.random() >= 1 / 3) return;
    (async () => {
      const win = await pickRelevantWin();
      if (win) {
        setSurpriseCard({ text: `While you were away, this came back to mind: "${win.text}"` });
        return;
      }
      // No wins logged yet — fall back to a companion moment, but only if
      // there's a real active pet to name (never a generic/fake pet).
      const petsRes = await listMyPets();
      if (!petsRes.ok) return;
      const active = petsRes.data.find((p) => p.id === profile?.activePetId);
      if (active) {
        setSurpriseCard({ text: `${active.nickname} seems especially happy to see you today.` });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.activePetId]));

  // No 'friend' placeholder — better to briefly show "Bonjour." than to
  // flash a name that's about to be replaced by the real one.
  const name = profile?.displayName;
  const streak = profile?.streak ?? 0;
  // Re-derived (cancel + reschedule) on every relevant change, rather than a
  // repeating OS trigger — so it's always accurate to "have I checked in
  // today," never a stale reminder for something already done.
  useEffect(() => { scheduleStreakNudge(streak, checkedInToday); }, [streak, checkedInToday]);

  // Adaptive challenge difficulty (lib/adaptiveDifficulty.ts) — recomputed
  // on every focus so it always reflects today's real state, not a stale
  // snapshot from whenever the app was last opened.
  const [tier, setTier] = useState<DifficultyTier>('standard');
  const loadDifficultyTier = useCallback(async () => {
    const [challengesRes, moodsRes] = await Promise.all([
      listRecentChallenges(7),
      listRecentMoods(7),
    ]);
    const completionRate7d = challengesRes.ok ? completionRateFromChallenges(challengesRes.data) : null;
    const moodAvg7d = moodsRes.ok ? moodAverageFromEntries(moodsRes.data) : null;
    const recentRelapse = recentTobaccoRelapse(tobacco.relapses, tobacco.quitDate) || recentAlcoholSlip(alcohol.weekLog);
    const freshStartAtOnboarding = onboardingContext.pastHelp.includes('fresh_start');
    setTier(computeDifficultyTier({ streak, completionRate7d, moodAvg7d, recentRelapse }, freshStartAtOnboarding));
  }, [streak, tobacco.relapses, tobacco.quitDate, alcohol.weekLog, onboardingContext.pastHelp]);
  useFocusEffect(useCallback(() => { loadDifficultyTier(); }, [loadDifficultyTier]));
  // All 5 while onboarding data hasn't loaded yet, or if somehow empty —
  // never silently hide every tile.
  const selectedAreas = profile?.focusAreas?.length ? profile.focusAreas : ALL_AREAS;

  // ---- focus-area tile summaries -------------------------------------------
  const tobaccoDays = tobacco.quitDate ? Math.max(0, daysBetween(new Date(tobacco.quitDate), new Date())) : 0;
  const tobaccoProgress = Math.min(100, (tobaccoDays / 30) * 100);

  const weekFreeDays = last7Days().filter((d) => alcohol.weekLog[d] === 'free').length;
  const alcoholProgress = Math.min(100, (weekFreeDays / 7) * 100);

  const vapeWeekFreeDays = last7Days().filter((d) => vape.weekLog[d] === 'free').length;
  const vapingProgress = Math.min(100, (vapeWeekFreeDays / 7) * 100);

  const studyDone = study.goals.filter((g) => g.done).length;
  const studyTotal = study.goals.length || 1;
  const studyProgress = (studyDone / studyTotal) * 100;

  const screenMinutesToday = screenState.logs[todayKey()] ?? 0;
  const screenProgress = Math.min(100, (screenMinutesToday / 240) * 100);

  // "Today's balance" means today — a mood logged yesterday (or last month)
  // shouldn't keep reading as a real check-in forever.
  const moodLoggedToday = mind.lastMoodLabel != null && mind.lastMoodAt != null
    && daysBetween(new Date(mind.lastMoodAt), new Date()) === 0;
  const mindProgress = moodLoggedToday ? 100 : 0;

  const progressByArea: Record<string, number> = {
    tobacco: tobaccoProgress, alcohol: alcoholProgress, vaping: vapingProgress, study: studyProgress,
    mind: mindProgress, screen: 100 - screenProgress,
  };
  // Same brand color as each area's Home tile (colors.cat*) — one real ring
  // per area the user actually selected, not a fixed count.
  const colorByArea: Record<string, string> = {
    tobacco: colors.catTobacco, alcohol: colors.catAlcohol, vaping: colors.catVaping, mind: colors.catMind,
    study: colors.catStudy, screen: colors.catScreen,
  };
  const ringAreas = selectedAreas.map((a) => ({ pct: progressByArea[a] ?? 0, color: colorByArea[a] ?? colors.rose }));
  const activeProgress = ringAreas.map((a) => a.pct);
  const overallPct = activeProgress.length
    ? Math.round(activeProgress.reduce((a, b) => a + b, 0) / activeProgress.length)
    : 0;

  // Records today's balance into local history, then compares against the
  // trailing 6 days (today excluded) so the ring means something relative to
  // this user's own recent pattern, not just a flat number against nothing.
  // Waits for at least 3 days of history before showing anything, rather
  // than a misleading comparison from one or two data points.
  useEffect(() => {
    if (!activeProgress.length) return;
    const today = todayKey();
    setBalanceHistory((prev) => (prev.days[today] === overallPct ? prev : { days: { ...prev.days, [today]: overallPct } }));
  }, [overallPct, activeProgress.length]);
  const priorValues = last7Days().slice(0, 6)
    .map((d) => balanceHistory.days[d])
    .filter((v): v is number => v != null);
  const trailingAvg = priorValues.length >= 3 ? Math.round(priorValues.reduce((a, b) => a + b, 0) / priorValues.length) : null;
  const balanceDelta = trailingAvg != null ? overallPct - trailingAvg : null;

  const MIN_DWELL_MS = 2 * 60 * 1000; // 2 minutes — matches ORIGINAL.html

  // Whole minutes left before a just-added manual challenge can be marked
  // done, or 0 once it's eligible — shown up front as a subLabel (see
  // render below) so the wait is visible before tapping, not just a toast
  // that fires after an attempt that was always going to be rejected.
  function dwellMinutesLeft(c: ChallengeRow): number {
    const remaining = MIN_DWELL_MS - (Date.now() - new Date(c.created_at).getTime());
    return Math.max(0, Math.ceil(remaining / 60000));
  }

  // Un-completing isn't offered anymore: completion is server-recorded (with
  // a reflection answer and real XP), not a local flag you can flip back.
  function tapChallenge(c: ChallengeRow) {
    if (c.completed_at) return;
    if (c.kind !== 'manual') {
      show(KIND_HINT[c.kind] ?? 'This completes automatically.', 'info');
      return;
    }
    if (dwellMinutesLeft(c) > 0) {
      show('Give it a couple minutes before marking this done.', 'info');
      return;
    }
    verify(c.text, undefined, async (payload) => {
      if (!payload) return; // "Not now" — task stays pending, nothing sent
      const res = await completeChallenge(c.id, payload);
      if (!res.ok) {
        // Queued instead of shown as an error when it's specifically a
        // connectivity failure — lib/offlineQueue.ts replays this exact
        // completeChallenge call once back online. completed_at is real
        // server state (this list is fetched, not local), so it's patched
        // in optimistically here — otherwise the checkbox would just look
        // like nothing happened and invite a confusing second attempt.
        if (isOffline()) {
          await enqueueChallenge(c.id, payload);
          setChallenges((prev) => prev.map((x) => (x.id === c.id ? { ...x, completed_at: new Date().toISOString() } : x)));
          show("Marked done — will sync once you're back online", 'success');
          return;
        }
        return show(res.error, 'error');
      }
      show(res.data > 0 ? `+${res.data} XP` : "Logged — today's challenge XP is used up", 'success');
      refresh();
      loadChallenges();
    });
  }
  async function deleteChallenge(id: string) {
    const res = await deletePendingChallenge(id);
    if (!res.ok) return show(res.error, 'error');
    loadChallenges();
  }
  async function generateAIChallenges() {
    if (!genRemaining) {
      return show('Daily generation limit reached — more tomorrow.', 'error');
    }
    // Non-AI, pool-based generation — this feature has never called out to
    // any AI provider, always picks from the pools for the user's selected
    // focus areas. The server still validates the text and enforces the
    // daily generation cap — this isn't just client-side flavor. Late-night
    // items (e.g. "step outside") are filtered by device local time — never
    // serve an outdoor suggestion at 11pm.
    const timeBand = currentTimeBand();
    const pool = selectedAreas
      .flatMap((a) => CHALLENGE_POOL[a]?.[tier] ?? [])
      .filter((item) => !(timeBand === 'lateNight' && item.avoidLateNight))
      .map((item) => item.text);
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
    const res = await generateChallenges(shuffled);
    if (!res.ok) return show(res.error, 'error');
    loadChallenges();
  }
  const [repairing, setRepairing] = useState(false);
  const repairWindowMs = 48 * 3600 * 1000;
  const repairEligible = !!(
    profile?.preBreakStreak != null && profile.streakBrokenAt
    && Date.now() - new Date(profile.streakBrokenAt).getTime() < repairWindowMs
  );
  async function onRepairStreak() {
    setRepairing(true);
    const res = await repairStreak();
    setRepairing(false);
    if (!res.ok) return show(res.error, 'error');
    show(`Streak restored — ${res.data} days`, 'success');
    refresh();
  }

  function addChallengeManually() {
    prompt(
      'Add a challenge',
      'What do you want to add to today\'s list?',
      async (text) => {
        if (!text?.trim()) return;
        const res = await addManualChallenge(text.trim());
        if (!res.ok) return show(res.error, 'error');
        loadChallenges();
      },
    );
  }

  function addMyGoal() {
    // "AI-tracked" is honest-but-manual for now: you write the goal, there's
    // no automatic progress detection.
    prompt('Add a goal', 'What are you working toward?', (text) => {
      if (!text?.trim()) return;
      setMyGoals((prev) => [...prev, { id: `goal-${Date.now()}`, text: text.trim() }]);
    });
  }
  function deleteMyGoal(id: string) {
    setMyGoals((prev) => prev.filter((g) => g.id !== id));
  }

  const allTiles = [
    { key: 'tobacco', icon: 'tobacco' as const, color: colors.catTobacco, name: 'Tobacco', sub: `${tobaccoDays} days free`, progress: tobaccoProgress, onPress: () => router.push('/tobacco') },
    { key: 'alcohol', icon: 'alcohol' as const, color: colors.catAlcohol, name: 'Alcohol', sub: `${weekFreeDays} free days`, progress: alcoholProgress, onPress: () => router.push('/alcohol') },
    { key: 'vaping', icon: 'vape' as const, color: colors.catVaping, name: 'Vaping', sub: `${vapeWeekFreeDays} free days`, progress: vapingProgress, onPress: () => router.push('/vaping') },
    { key: 'mind', icon: 'mind' as const, color: colors.catMind, name: 'Emotional wellbeing', sub: moodLoggedToday ? `Feeling ${mind.lastMoodLabel}` : 'No mood logged yet', progress: mindProgress, onPress: () => router.push('/tabs/mind') },
    { key: 'study', icon: 'academics' as const, color: colors.catStudy, name: 'Academics', sub: `${studyDone}/${studyTotal} goals`, progress: studyProgress, onPress: () => router.push('/tabs/study') },
    { key: 'screen', icon: 'screen' as const, color: colors.catScreen, name: 'Technology', sub: `${screenMinutesToday} min today`, progress: screenProgress, onPress: () => router.push('/screen') },
  ];
  const visibleTiles = allTiles.filter((t) => selectedAreas.includes(t.key));

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. Home is a long
          screen (calendar, tiles, challenges) — a toast fired from
          anything below the fold otherwise renders off-screen above
          whatever's currently visible. Prompt and TaskVerificationModal
          are unaffected — both use a real <Modal>. */}
      <Feedback />
      <ScrollView
        style={{ backgroundColor: palette.bg }}
        contentContainerStyle={styles.wrap}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={palette.accent} />}
      >
      <Prompt />
      {/* Top bar */}
      <View style={styles.top}>
        <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Logo size={22} />
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={{ flexShrink: 1, fontFamily: typography.serifMedium, fontSize: 26, color: palette.text }}
            >
              Bonjour{name ? `, ${name}` : ''}.
            </Text>
          </View>
          <Mini style={{ marginTop: 2 }}>{formatWeekday()}</Mini>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          {/* Deliberately always blush/roseDeep, not palette-driven — a fixed
              brand-pink streak mark (like a flame), same "stays constant
              regardless of the toggle" intent as Card's dark variant. */}
          <Pressable
            onPress={() => router.push('/report')}
            onPressIn={streakBadgeScale.onPressIn}
            onPressOut={streakBadgeScale.onPressOut}
          >
            <Animated.View
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.blush,
                borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12,
                transform: [{ scale: streakBadgeScale.scale }],
              }}
            >
              <AnimatedFlame size={16} color={colors.roseDeep} active={streak > 0} />
              <Text style={{ fontWeight: '700', fontSize: 14, color: colors.roseDeep }}>{streak}</Text>
            </Animated.View>
          </Pressable>
          {freezesOwned > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: palette.surfaceAlt, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 10 }}>
              <Text style={{ fontSize: 13 }}>🧊</Text>
              <Text style={{ fontWeight: '700', fontSize: 13, color: palette.textMuted }}>{freezesOwned}</Text>
            </View>
          )}
          <Avatar initial={name ? name.charAt(0).toUpperCase() : ''} onPress={() => router.push('/tabs/profile')} />
        </View>
      </View>

      {/* Gentle Continuation (Zeigarnik effect, beta-testing UX pass, Aug
          2026) — a soft "pick up where you left off" prompt, only for a
          returning user who's genuinely already done something (never shown
          to a brand-new profile with nothing to continue), and only until
          today's check-in is actually done. References something real —
          the streak, or their own goal count — never a vague nudge. */}
      {!checkedInToday && !loading && (streak > 0 || myGoals.length > 0) && (
        <GentleContinuationBanner
          text={
            streak > 0
              ? `You're already on a ${streak}-day streak — tap here for today's 60-second check-in.`
              : `You've already set up ${myGoals.length} goal${myGoals.length === 1 ? '' : 's'} — tap here for today's 60-second check-in.`
          }
          onPress={() => router.push('/checkin')}
        />
      )}

      {/* Serendipitous Discovery */}
      {surpriseCard && (
        <SurpriseCard text={surpriseCard.text} onDismiss={() => setSurpriseCard(null)} />
      )}

      {/* Today's balance */}
      <Card variant="tint" style={{ alignItems: 'center' }}>
        <Mini>Today's balance</Mini>
        <View style={{ marginVertical: 4 }}>
          <BalanceRing
            areas={ringAreas}
            overallPct={overallPct}
            empty={overallPct === 0 && Object.keys(balanceHistory.days).length === 0}
          />
        </View>
        {balanceDelta != null && (
          <Mini style={{ color: balanceDelta >= 0 ? palette.good : palette.textMuted, fontWeight: '700', marginBottom: 2 }}>
            {balanceDelta > 0 ? '+' : ''}{balanceDelta}% vs your recent average
          </Mini>
        )}
        <Mini>Tap a focus area to check in</Mini>
        {/* Ambient Social Proof — a quiet real number, not a leaderboard;
            hidden entirely (see getCommunityPulseToday's own comment) until
            it loads or if it's simply not available on this deployment. */}
        {communityPulse != null && communityPulse > 0 && (
          <Mini style={{ marginTop: 8, opacity: 0.7 }}>
            {communityPulse.toLocaleString()} moment{communityPulse === 1 ? '' : 's'} of focus shared today
          </Mini>
        )}
      </Card>

      {repairEligible && (
        <Card variant="tint" style={{ borderColor: palette.accent }}>
          <Mini style={{ marginBottom: 4 }}>Your streak broke — no pressure</Mini>
          <Text style={{ color: palette.text, fontSize: 13.5, lineHeight: 19 }}>
            You can restore your {profile!.preBreakStreak}-day streak for free, but only for a couple more days.
          </Text>
          <Button title="Restore my streak" size="sm" loading={repairing} onPress={onRepairStreak} style={{ marginTop: 10 }} />
        </Card>
      )}

      <SectionLabel>Your streak</SectionLabel>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 26, color: palette.accent }}>{streak}</Text>
            <Mini>day streak</Mini>
          </View>
        </View>
        <MonthCalendar streakDays={streakDays} />
        <Mini style={{ marginTop: 8 }}>Each ringed day is today. Filled days are your streak. Keep it alive!</Mini>
        <Button
          title={checkedInToday ? "Today's check-in done ✓" : "Do today's 60-second check-in"}
          size="sm"
          onPress={() => router.push('/checkin')}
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

      <SectionLabel style={{ marginTop: 20 }}>Your goals</SectionLabel>
      <Card>
        {myGoals.length === 0 ? (
          <Mini style={{ paddingVertical: 4 }}>No goals yet — add one below.</Mini>
        ) : (
          myGoals.map((g) => (
            <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: palette.text }}>{g.text}</Text>
              <DeleteGoalButton onPress={() => deleteMyGoal(g.id)} />
            </View>
          ))
        )}
        <Button title="+ Add a goal" variant="ghost" size="sm" onPress={addMyGoal} style={{ marginTop: myGoals.length ? 6 : 0 }} />
      </Card>

      <SectionLabel>Today's challenges</SectionLabel>
      {/* Only speaks up when it differs from the default — a quiet, honest
          explanation for why today's set looks different, not a status
          badge shown every day. */}
      {tier === 'gentle' && (
        <Mini style={{ marginHorizontal: 4, marginBottom: 6 }}>
          {toneText(toneState.tone, {
            gentle: 'Gentler challenges today — go easy on yourself.',
            direct: 'Gentler challenges today. Ease up, then get back to it.',
          })}
        </Mini>
      )}
      {tier === 'challenging' && (
        <Mini style={{ marginHorizontal: 4, marginBottom: 6 }}>
          {toneText(toneState.tone, {
            gentle: "You're on a roll — a few tougher challenges today.",
            direct: "You've earned harder challenges today. Don't coast.",
          })}
        </Mini>
      )}
      <Card style={{ paddingVertical: 4, paddingHorizontal: 20 }}>
        {challenges.length === 0 ? (
          <Mini style={{ paddingVertical: 14 }}>No challenges yet — generate or add one below.</Mini>
        ) : (
          challenges.map((c) => {
            const waitMin = c.kind === 'manual' && !c.completed_at ? dwellMinutesLeft(c) : 0;
            return (
              <CheckItem
                key={c.id}
                label={c.text}
                done={!!c.completed_at}
                onToggle={() => tapChallenge(c)}
                onDelete={c.completed_at ? undefined : () => deleteChallenge(c.id)}
                rightSlot={c.kind !== 'manual' && !c.completed_at ? <Mini>auto</Mini> : undefined}
                subLabel={waitMin > 0 ? <Mini>Ready to check off in {waitMin} min</Mini> : undefined}
              />
            );
          })
        )}
      </Card>
      <Button
        title={genRemaining === 0 ? 'Generation limit reached today' : 'Generate today\'s challenges (AI)'}
        icon="sparkle"
        onPress={generateAIChallenges}
        disabled={genRemaining === 0}
        style={{ marginTop: 2 }}
      />
      {genRemaining !== null && genRemaining > 0 && (
        <Mini style={{ marginTop: 4, marginHorizontal: 4 }}>{genRemaining} generation{genRemaining === 1 ? '' : 's'} left today</Mini>
      )}
      <Button title="+ Add a challenge manually" variant="ghost" size="sm" onPress={addChallengeManually} style={{ marginTop: 8 }} />
      <Button title="View this week's report" variant="ghost" icon="trend" onPress={() => router.push('/report')} style={{ marginTop: 10 }} />

      <TaskVerificationModal />
      </ScrollView>
    </ScreenEnter>
  );
}

// GentleContinuationBanner — Home's "pick up where you left off" prompt.
function GentleContinuationBanner({ text, onPress }: { text: string; onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} accessibilityRole="button" accessibilityLabel={text}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Card variant="tint" style={{ borderColor: palette.accent, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="check" size={18} color={palette.accent} />
          <Text style={{ flex: 1, color: palette.text, fontSize: 13.5, lineHeight: 19 }}>{text}</Text>
        </Card>
      </Animated.View>
    </Pressable>
  );
}

// SurpriseCard — Home's occasional Serendipitous Discovery moment.
function SurpriseCard({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Card variant="tint" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
      <Text style={{ fontSize: 16 }}>✨</Text>
      <Text style={{ flex: 1, color: palette.text, fontSize: 13.5, lineHeight: 19 }}>{text}</Text>
      <Pressable onPress={onDismiss} onPressIn={onPressIn} onPressOut={onPressOut} hitSlop={8} accessibilityRole="button" accessibilityLabel="Dismiss">
        <Animated.View style={{ transform: [{ scale }] }}>
          <Text style={{ color: palette.textMuted, fontSize: 18, paddingHorizontal: 2 }}>×</Text>
        </Animated.View>
      </Pressable>
    </Card>
  );
}

// DeleteGoalButton — extracted out of the myGoals.map() above so each
// row's delete button gets its own usePressScale() instance (a single
// shared scale value would animate every goal row together on any one tap).
function DeleteGoalButton({ onPress }: { onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete goal">
      <Animated.View style={{ transform: [{ scale }] }}>
        <Text style={{ color: palette.textMuted, fontSize: 20, paddingHorizontal: 4 }}>×</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
});
