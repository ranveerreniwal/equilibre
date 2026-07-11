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
import { BadgeStats } from './badges';
import { getJSON, daysBetween } from './localStore';
import {
  TOBACCO_KEY, DEFAULT_TOBACCO, ALCOHOL_KEY, DEFAULT_ALCOHOL,
  STUDY_KEY, DEFAULT_STUDY, SCREEN_KEY, DEFAULT_SCREEN, MIND_KEY, DEFAULT_MIND,
} from './trackers';

export async function loadFullBadgeStats(): Promise<BadgeStats> {
  const [remote, tobacco, alcohol, study, screenState, mind] = await Promise.all([
    loadRemoteStats(),
    getJSON(TOBACCO_KEY, DEFAULT_TOBACCO),
    getJSON(ALCOHOL_KEY, DEFAULT_ALCOHOL),
    getJSON(STUDY_KEY, DEFAULT_STUDY),
    getJSON(SCREEN_KEY, DEFAULT_SCREEN),
    getJSON(MIND_KEY, DEFAULT_MIND),
  ]);

  const tobaccoDays = tobacco.quitDate ? Math.max(0, daysBetween(new Date(tobacco.quitDate), new Date())) : 0;
  const alcoholFreeDays = Object.values(alcohol.weekLog).filter((v) => v === 'free').length;
  const grassMissions = Object.values(screenState.missionDone).filter(Boolean).length;
  const photoVerifiedGoals = study.goals.filter((g) => g.done && !!g.photoUri).length;

  return {
    ...remote,
    moodCount: mind.moodCount,
    focusSessions: study.focusSessionsCount,
    wheelSpins: study.wheelSpinsCount,
    grassMissions,
    tobaccoDays,
    alcoholFreeDays,
    petalsEarnedTotal: remote.xp,
    photoVerifiedGoals,
  };
}
