// ============================================================================
// lib/triggerAwareSupport.ts — proactive, gentle support before a
// historically-harder time window. Pure arithmetic on real per-day data, no
// AI, no alarming language.
// ----------------------------------------------------------------------------
// Scope note: same ceiling as lib/patternInsights.ts — Tobacco's relapse
// data is a running counter + current quit-date only, no per-day log, so
// "cravings cluster Friday evenings" isn't honestly computable for it and it
// deliberately isn't wired in there. Alcohol and Vaping both keep a real
// per-day weekLog (free vs. drink/vape), so this works for both — generic
// over the "risk" outcome value (research review, Aug 2026: this was
// alcohol-only despite Vaping's weekLog already matching the exact shape).
// ============================================================================

import { currentTimeBand } from './timeOfDay';

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MIN_TOTAL_LOGGED_DAYS = 14;
const MIN_SAME_WEEKDAY_COUNT = 3;
const RISK_RATE_THRESHOLD = 0.5; // >=50% of logged samples on that weekday were the risk outcome

export interface RiskWeekday { weekday: number; label: string; rate: number }

// Finds the single weekday with the highest risk-outcome rate, if it clears
// both the sample-size and rate thresholds — never asserted from 1-2 data
// points. `riskOutcome` is whichever non-'free' value counts as a slip for
// this tracker ('drink' for Alcohol, 'vape' for Vaping).
export function findRiskWeekday<R extends string>(
  weekLog: Record<string, 'free' | R>,
  riskOutcome: R,
): RiskWeekday | null {
  const entries = Object.entries(weekLog);
  if (entries.length < MIN_TOTAL_LOGGED_DAYS) return null;

  const byWeekday: Record<number, ('free' | R)[]> = {};
  for (const [date, outcome] of entries) {
    const wd = new Date(`${date}T00:00:00`).getDay();
    (byWeekday[wd] ??= []).push(outcome);
  }

  let best: RiskWeekday | null = null;
  for (let wd = 0; wd < 7; wd++) {
    const outcomes = byWeekday[wd] ?? [];
    if (outcomes.length < MIN_SAME_WEEKDAY_COUNT) continue;
    const rate = outcomes.filter((o) => o === riskOutcome).length / outcomes.length;
    if (rate >= RISK_RATE_THRESHOLD && (!best || rate > best.rate)) {
      best = { weekday: wd, label: WEEKDAY_NAMES[wd], rate };
    }
  }
  return best;
}

// Only true when we're actually approaching/in the risk window — same
// weekday, afternoon or evening (not first thing in the morning, which
// isn't "before the window," it's a different day's concern entirely).
export function shouldOfferProactiveSupport<R extends string>(
  weekLog: Record<string, 'free' | R>,
  riskOutcome: R,
  now: Date = new Date(),
): RiskWeekday | null {
  const risk = findRiskWeekday(weekLog, riskOutcome);
  if (!risk) return null;
  if (now.getDay() !== risk.weekday) return null;
  const band = currentTimeBand(now);
  if (band !== 'afternoon' && band !== 'evening') return null;
  return risk;
}
