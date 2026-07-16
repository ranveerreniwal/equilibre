// ============================================================================
// lib/adaptiveDifficulty.ts — challenge difficulty from real, already-
// collected signals (streak, recent challenge-completion rate, recent mood,
// recent relapse). Pure arithmetic, no AI, no network calls of its own —
// callers fetch the raw rows and pass in already-computed signals.
//
// Safety overrides progress: a recent relapse or low mood always wins
// Gentle, even over a long streak — never serve "harder" right after a
// relapse or a low patch. See computeDifficultyTier for the exact order.
// ============================================================================

export type DifficultyTier = 'gentle' | 'standard' | 'challenging';

export interface DifficultySignals {
  streak: number;
  completionRate7d: number | null; // 0-1, or null = not enough data to trust
  moodAvg7d: number | null;        // 1-10, or null = not enough data to trust
  recentRelapse: boolean;
}

// Minimum data before a signal is trusted at all — below these, the signal
// is treated as absent (null), never as a default value that could bias the
// tier one way or the other.
export const MIN_CHALLENGES_FOR_COMPLETION_RATE = 3;
export const MIN_MOOD_ENTRIES = 2;

const LOW_MOOD_THRESHOLD = 4;    // out of 10 — "struggling"
const GOOD_MOOD_THRESHOLD = 6;   // out of 10 — required (if known) for Challenging
const CHALLENGING_STREAK_MIN = 14;
const CHALLENGING_COMPLETION_MIN = 0.8;
const RELAPSE_WINDOW_DAYS = 3;   // tobacco
const ALCOHOL_SLIP_WINDOW_DAYS = 2;

// Reduces a window of challenge rows to a completion rate, or null if there
// isn't enough of them yet to mean anything.
export function completionRateFromChallenges(rows: { completed_at: string | null }[]): number | null {
  if (rows.length < MIN_CHALLENGES_FOR_COMPLETION_RATE) return null;
  const completed = rows.filter((r) => r.completed_at !== null).length;
  return completed / rows.length;
}

// Reduces a window of mood values (1-10) to an average, or null if there
// aren't enough entries yet.
export function moodAverageFromEntries(moods: number[]): number | null {
  if (moods.length < MIN_MOOD_ENTRIES) return null;
  return moods.reduce((a, b) => a + b, 0) / moods.length;
}

// Tobacco has no per-event relapse log — only a running count and the
// current quit-date (which resets on every relapse, including the first
// ever quit). relapses > 0 rules out "this is their first-ever attempt";
// quitDate within the window means that reset just happened.
export function recentTobaccoRelapse(relapses: number, quitDate: string | null): boolean {
  if (relapses <= 0 || !quitDate) return false;
  const days = (Date.now() - new Date(quitDate).getTime()) / 86400000;
  return days >= 0 && days <= RELAPSE_WINDOW_DAYS;
}

// Alcohol's weekLog has real per-day entries, so this one's exact, not
// inferred: any 'drink' day within the window.
export function recentAlcoholSlip(weekLog: Record<string, 'free' | 'drink'>): boolean {
  const now = Date.now();
  return Object.entries(weekLog).some(([date, outcome]) => {
    if (outcome !== 'drink') return false;
    const days = (now - new Date(`${date}T00:00:00`).getTime()) / 86400000;
    return days >= 0 && days <= ALCOHOL_SLIP_WINDOW_DAYS;
  });
}

// Priority-ordered: a recent relapse or a low mood always wins Gentle, even
// over a long streak or a high completion rate — this is what "never
// cheerful right after a relapse" means as actual logic, not just a vibe.
//
// freshStartAtOnboarding (lib/trackers.ts's OnboardingPastHelp
// 'fresh_start' — the user told onboarding nothing's really worked for them
// before) only ever matters at true cold start: streak 0, no mood or
// completion data yet, no relapse. The instant any real signal exists, it's
// ignored — real data always outranks a one-time onboarding answer.
export function computeDifficultyTier(s: DifficultySignals, freshStartAtOnboarding = false): DifficultyTier {
  if (s.recentRelapse) return 'gentle';
  if (s.moodAvg7d !== null && s.moodAvg7d < LOW_MOOD_THRESHOLD) return 'gentle';

  const streakQualifies = s.streak >= CHALLENGING_STREAK_MIN;
  const completionQualifies = s.completionRate7d !== null && s.completionRate7d >= CHALLENGING_COMPLETION_MIN;
  const moodOk = s.moodAvg7d === null || s.moodAvg7d >= GOOD_MOOD_THRESHOLD;
  if (streakQualifies && completionQualifies && moodOk) return 'challenging';

  const noRealSignalYet = s.streak === 0 && s.completionRate7d === null && s.moodAvg7d === null && !s.recentRelapse;
  if (freshStartAtOnboarding && noRealSignalYet) return 'gentle';

  return 'standard';
}
