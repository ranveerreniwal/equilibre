// ============================================================================
// lib/patternInsights.ts — real patterns detected from the user's own data,
// reflected back to them. Pure arithmetic on already-collected data, no AI.
// Every function returns null unless there's genuinely enough data to
// support the claim — never assert a pattern from a couple of data points.
//
// Scope note: tobacco relapses are a running counter + current quit-date
// only (no per-event log), so a "never relapsed on a weekday"-style claim
// isn't honestly computable for tobacco. Alcohol's weekLog has real
// per-day entries, so that pattern is implemented there instead — this is
// the real ceiling of what's actually stored, not an oversight.
// ============================================================================

export interface MoodEntry { mood: number; created_at: string }
export interface JournalEntry { created_at: string }

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// Need real contrast on both sides before trusting a difference — not just
// "more than zero" days.
const MIN_DAYS_EACH_SIDE = 4;
const MIN_MOOD_DIFFERENCE = 1.5; // out of 10 — a real gap, not noise

// "Your mood is consistently higher on days you journal."
export function moodJournalCorrelation(moods: MoodEntry[], journalEntries: JournalEntry[]): string | null {
  const journalDays = new Set(journalEntries.map((j) => dayKey(j.created_at)));
  const withJournal: number[] = [];
  const withoutJournal: number[] = [];
  for (const m of moods) {
    (journalDays.has(dayKey(m.created_at)) ? withJournal : withoutJournal).push(m.mood);
  }
  if (withJournal.length < MIN_DAYS_EACH_SIDE || withoutJournal.length < MIN_DAYS_EACH_SIDE) return null;
  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
  if (avg(withJournal) - avg(withoutJournal) >= MIN_MOOD_DIFFERENCE) {
    return 'Your mood is consistently higher on days you journal.';
  }
  return null;
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MIN_TOTAL_LOGGED_DAYS = 14;
const MIN_SAME_WEEKDAY_COUNT = 3;

// "You've never logged a drink on a Tuesday." Only for a weekday that's
// been logged at least MIN_SAME_WEEKDAY_COUNT times and has a perfect
// free record — a real, positive pattern worth naming, not a guess.
export function alcoholWeekdayConsistency(weekLog: Record<string, 'free' | 'drink'>): string | null {
  const entries = Object.entries(weekLog);
  if (entries.length < MIN_TOTAL_LOGGED_DAYS) return null;
  const byWeekday: Record<number, ('free' | 'drink')[]> = {};
  for (const [date, outcome] of entries) {
    const wd = new Date(`${date}T00:00:00`).getDay();
    (byWeekday[wd] ??= []).push(outcome);
  }
  for (let wd = 0; wd < 7; wd++) {
    const outcomes = byWeekday[wd] ?? [];
    if (outcomes.length >= MIN_SAME_WEEKDAY_COUNT && outcomes.every((o) => o === 'free')) {
      return `You've never logged a drink on a ${WEEKDAY_NAMES[wd]} — a real pattern worth protecting.`;
    }
  }
  return null;
}

// Runs every detector and returns only the patterns that actually cleared
// their data threshold — callers show whatever comes back (0, 1, or more),
// never pad with something generic when the list is empty.
export function detectPatterns(input: {
  moods: MoodEntry[];
  journalEntries: JournalEntry[];
  alcoholWeekLog: Record<string, 'free' | 'drink'>;
}): string[] {
  const patterns: (string | null)[] = [
    moodJournalCorrelation(input.moods, input.journalEntries),
    alcoholWeekdayConsistency(input.alcoholWeekLog),
  ];
  return patterns.filter((p): p is string => p !== null);
}
