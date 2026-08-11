// ============================================================================
// lib/badgeStats.ts — merges server stats (lib/actions.ts loadBadgeStats)
// with the local-only trackers (mood count, focus sessions, wheel spins,
// grass missions, tobacco/alcohol days) that badges.ts's real 22 conditions
// need but the backend doesn't track. petalsEarnedTotal reuses xp directly:
// award_xp grants Petals 1:1 in the same call (migration 0008), so total XP
// ever earned already equals total Petals ever earned, even after some
// Petals have since been spent.
// ============================================================================

import { loadBadgeStats as loadRemoteStats } from './actions';
import { BadgeStats, BADGES, isNight } from './badges';
import { getJSON, setJSON, daysBetween } from './localStore';
import { supabase } from './supabase';
import { track, FocusAreaTag } from './analytics';
import { emitBadgeUnlocked } from './badgeUnlockBus';
import {
  TOBACCO_KEY, DEFAULT_TOBACCO, ALCOHOL_KEY, DEFAULT_ALCOHOL,
  VAPE_KEY, DEFAULT_VAPE,
  STUDY_KEY, DEFAULT_STUDY, SCREEN_KEY, DEFAULT_SCREEN, MIND_KEY, DEFAULT_MIND,
  BADGES_KEY, DEFAULT_BADGES,
} from './trackers';

export async function loadFullBadgeStats(): Promise<BadgeStats> {
  const [remote, tobacco, alcohol, vape, study, screenState, mind, badgesState, earnedRows] = await Promise.all([
    loadRemoteStats(),
    getJSON(TOBACCO_KEY, DEFAULT_TOBACCO),
    getJSON(ALCOHOL_KEY, DEFAULT_ALCOHOL),
    getJSON(VAPE_KEY, DEFAULT_VAPE),
    getJSON(STUDY_KEY, DEFAULT_STUDY),
    getJSON(SCREEN_KEY, DEFAULT_SCREEN),
    getJSON(MIND_KEY, DEFAULT_MIND),
    getJSON(BADGES_KEY, DEFAULT_BADGES),
    supabase.rpc('my_earned_badges'),
  ]);
  const earnedBadgeKeys = new Set<string>(
    ((earnedRows.data ?? []) as { badge_key: string }[]).map((r) => r.badge_key),
  );

  const tobaccoDays = tobacco.quitDate ? Math.max(0, daysBetween(new Date(tobacco.quitDate), new Date())) : 0;
  const alcoholFreeDays = Object.values(alcohol.weekLog).filter((v) => v === 'free').length;
  const vapeFreeDays = Object.values(vape.weekLog).filter((v) => v === 'free').length;
  const grassMissions = Object.values(screenState.missionDone).filter(Boolean).length;
  const verifiedGoals = study.goals.filter((g) => g.done && !!g.verified).length;

  // Once earned, stays earned — persisted the first time the app is open
  // during the night window, instead of being re-derived from the clock
  // (which used to un-earn it again once morning came).
  let nightOwlEarned = badgesState.nightOwlEarned;
  if (!nightOwlEarned && isNight()) {
    nightOwlEarned = true;
    setJSON(BADGES_KEY, { ...badgesState, nightOwlEarned: true });
  }

  const stats: BadgeStats = {
    ...remote,
    moodCount: mind.moodCount,
    focusSessions: study.focusSessionsCount,
    wheelSpins: study.wheelSpinsCount,
    grassMissions,
    tobaccoDays,
    alcoholFreeDays,
    vapeFreeDays,
    petalsEarnedTotal: remote.xp,
    verifiedGoals,
    nightOwlEarned,
    earnedBadgeKeys,
  };

  // Any core badge whose live condition is true right now but isn't
  // recorded server-side yet gets recorded — fire-and-forget, idempotent
  // (the RPC upserts once). Reflected in this call's result immediately so
  // the UI doesn't have to wait for a refetch.
  for (const b of BADGES) {
    if (!earnedBadgeKeys.has(b.key) && b.earned(stats)) {
      earnedBadgeKeys.add(b.key);
      supabase.rpc('record_badge_earned', { p_badge_key: b.key }).then(() => {});
      track('badge_earned', b.focus ? { focusArea: b.focus as FocusAreaTag } : undefined);
      emitBadgeUnlocked(b);
    }
  }

  return stats;
}
