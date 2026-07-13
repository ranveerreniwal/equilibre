// ============================================================================
// lib/petSystem/moodEngine.ts — the Study pet's mood, from real activity.
// ----------------------------------------------------------------------------
// Replaces the old lifetime-total-XP energy tiers (a user who'd farmed a lot
// of XP months ago stayed "hyper" forever, even having not studied in
// weeks). Mood now comes from two real, already-tracked signals:
//   - studyMinutesToday: a real completed Pomodoro/focus session today
//     (study.focusMinutesToday, incremented only when a session finishes)
//   - streak: the server-tracked daily streak (profiles.streak)
// No randomness, no placeholders — both inputs are real user activity.
// ============================================================================

export type PetMood = 'sleepy' | 'content' | 'happy';

export function moodForActivity(studyMinutesToday: number, streak: number): PetMood {
  const studiedToday = studyMinutesToday > 0;
  const hasStreak = streak > 0;
  if (studiedToday && hasStreak) return 'happy';
  if (studiedToday || hasStreak) return 'content';
  return 'sleepy';
}

export const MOOD_LABEL: Record<PetMood, string> = {
  happy: 'feeling great — thanks for showing up today',
  content: 'doing okay',
  sleepy: 'waiting for you to start a session',
};
