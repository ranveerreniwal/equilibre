// ============================================================================
// lib/recovery/alcoholTimeline.ts — real, published alcohol-recovery
// milestones, and the pure arithmetic that turns "days alcohol-free" into
// the three visual channels lib/recovery/Liver.tsx animates.
// ----------------------------------------------------------------------------
// Alcohol's evidence base is thinner and less granular than tobacco's (see
// the chat proposal) — no single canonical hour-by-hour body like the
// American Cancer Society's smoking list exists. Sources used here: NIAAA
// (National Institute on Alcohol Abuse and Alcoholism) general guidance on
// alcohol's health effects; Roehrs & Roth, "Sleep, Sleepiness, and Alcohol
// Use," Alcohol Research & Health, on REM-sleep disruption/rebound; and
// specifically Mehta G, et al. "Short-term abstinence from alcohol and
// changes in cardiovascular risk factors, liver function tests and
// cancer-related growth factors: a prospective observational study," BMJ
// Open 2018;8:e020673 — the actual "Dry January" science, the single
// strongest evidence point this file leans on (regular moderate-heavy
// drinkers, 1 month abstinent: ~15% less liver fat, ~25% improved insulin
// resistance, lower blood pressure/cholesterol, ~1.5kg average weight loss).
// Given that thinner base, no long-term (multi-year) milestone list is
// included the way tobacco's is — this only claims what's actually sourced.
// ============================================================================

import { RecoveryMilestone } from './tobaccoTimeline';

export const ALCOHOL_MILESTONES: RecoveryMilestone[] = [
  { id: 'bp-stabilize', label: 'Blood pressure and blood sugar begin to stabilize', days: 2, source: 'NIAAA general guidance' },
  { id: 'sleep', label: 'Sleep architecture starts normalizing as REM rebounds', days: 7, source: 'Roehrs & Roth, "Sleep, Sleepiness, and Alcohol Use," Alcohol Research & Health' },
  { id: 'liver-fat-start', label: 'Liver fat reduction begins', days: 14, source: 'Mechanism consistent with Mehta et al., BMJ Open 2018' },
  { id: 'liver-fat-month', label: '~15% less liver fat, ~25% better insulin resistance, lower blood pressure and cholesterol', days: 30, source: 'Mehta G, et al., BMJ Open 2018;8:e020673' },
  { id: 'metabolic-normalize', label: 'Continued normalizing of blood pressure and metabolic markers', days: 90, source: 'NIAAA' },
  { id: 'long-term-risk', label: 'Reduced long-term risk of liver disease progression and certain cancers with sustained abstinence', days: 365, source: 'NIAAA; CDC alcohol-and-cancer fact sheet' },
];

export interface LiverRecoveryChannels {
  vitality: number;       // 0-1: dull fatty tan -> healthy reddish-brown — liver-fat reduction (2wk-1mo, Mehta et al.) through continued normalization (3mo, NIAAA)
  clearProgress: number;  // 0-1: fatty marbling visible -> cleared — the same liver-fat reduction, read as visible marbling fading
  glow: number;            // 0-1: metabolic/cardiovascular halo — Mehta et al.'s 1-month combined marker improvements, building toward the 1yr long-term-risk reduction
}

function lerpStops(days: number, stops: [number, number][]): number {
  if (days <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [d0, v0] = stops[i];
    const [d1, v1] = stops[i + 1];
    if (days <= d1) {
      const t = (days - d0) / (d1 - d0);
      return v0 + (v1 - v0) * t;
    }
  }
  return stops[stops.length - 1][1];
}

const VITALITY_STOPS: [number, number][] = [
  [0, 0.1],
  [14, 0.3],    // liver-fat-start
  [30, 0.65],   // liver-fat-month
  [90, 0.9],    // metabolic-normalize
  [365, 1],
];
const CLEAR_STOPS: [number, number][] = [
  [0, 0],
  [14, 0.15],   // liver-fat-start
  [30, 0.5],    // liver-fat-month
  [90, 0.85],   // metabolic-normalize
  [365, 1],
];
const GLOW_STOPS: [number, number][] = [
  [0, 0],
  [30, 0.35],   // liver-fat-month (Mehta's combined marker improvements)
  [90, 0.6],
  [365, 1],       // long-term-risk
];

export function computeAlcoholRecoveryChannels(daysAlcoholFree: number): LiverRecoveryChannels {
  const days = Math.max(0, daysAlcoholFree);
  return {
    vitality: lerpStops(days, VITALITY_STOPS),
    clearProgress: lerpStops(days, CLEAR_STOPS),
    glow: lerpStops(days, GLOW_STOPS),
  };
}

// Alcohol has no quitDate the way tobacco does — just a dated free/drink log
// (lib/trackers.ts's AlcoholState.weekLog, which despite its name is never
// pruned; lib/patternInsights.ts and lib/badgeStats.ts already rely on it
// holding full history). The current streak is the count of consecutive
// logged 'free' days walking back from today — an unlogged day breaks it
// the same as a 'drink' day would, since assuming an unlogged day was clean
// would be exactly the kind of fabricated data point this feature can't do.
export function currentAlcoholFreeStreak(weekLog: Record<string, 'free' | 'drink'>, now: Date = new Date()): number {
  let streak = 0;
  for (let i = 0; ; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (weekLog[key] !== 'free') break;
    streak++;
  }
  return streak;
}

export function currentAlcoholMilestones(daysAlcoholFree: number): { reached: RecoveryMilestone | null; next: RecoveryMilestone | null } {
  const days = Math.max(0, daysAlcoholFree);
  let reached: RecoveryMilestone | null = null;
  let next: RecoveryMilestone | null = null;
  for (const m of ALCOHOL_MILESTONES) {
    if (days >= m.days) reached = m;
    else if (!next) next = m;
  }
  return { reached, next };
}
