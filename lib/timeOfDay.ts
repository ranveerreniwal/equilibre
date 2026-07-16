// ============================================================================
// lib/timeOfDay.ts — device-local time-of-day awareness.
// ----------------------------------------------------------------------------
// Pure arithmetic on Date.getHours() — no network, no AI. Used to keep
// challenges/prompts/missions from suggesting something genuinely
// inappropriate for the hour (an outdoor walk at 11pm, a "wake up and..."
// prompt at 9pm). Deliberately NOT applied to the Home greeting ("Bonjour,
// [name].") — that's a fixed brand line straight from ORIGINAL.html/
// CLAUDE.md, not a time-varying one.
// ============================================================================

export type TimeBand = 'morning' | 'afternoon' | 'evening' | 'lateNight';

export function currentTimeBand(date: Date = new Date()): TimeBand {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  return 'lateNight'; // 9pm - 5am
}

export const TIME_BAND_LABEL: Record<TimeBand, string> = {
  morning: 'morning',
  afternoon: 'afternoon',
  evening: 'evening',
  lateNight: 'late night',
};
