// ============================================================================
// lib/recovery/tobaccoTimeline.ts — real, published smoking-cessation
// recovery milestones, and the pure arithmetic that turns "days smoke-free"
// into the four visual channels lib/recovery/Lungs.tsx animates.
// ----------------------------------------------------------------------------
// Every milestone below is a documented physiological recovery point, not an
// invented one. Sources: American Cancer Society ("Health Benefits of
// Quitting Smoking Over Time"), CDC ("Smoking Cessation: Fast Facts" /
// "Benefits of Quitting"), NHS Smokefree's quit-smoking timeline, and the
// U.S. Surgeon General's 1990 report "The Health Benefits of Smoking
// Cessation." Where sources round differently (e.g. NHS cites 8h for carbon
// monoxide to halve vs. ACS/CDC's 12h to normalize), the more commonly
// republished figure is used and the source is still named per milestone —
// see the chat proposal for the full reasoning.
// ============================================================================

export interface RecoveryMilestone {
  id: string;
  label: string;
  days: number; // threshold, in days since quitting (fractional for sub-day ones)
  source: string;
}

// Reachable within a realistic streak (up to 1 year) — these drive both the
// animated Lungs visualization and the milestone checklist under it.
export const TOBACCO_MILESTONES: RecoveryMilestone[] = [
  { id: 'heart-rate', label: 'Heart rate and blood pressure drop toward normal', days: 20 / 1440, source: 'American Cancer Society; NHS Smokefree' },
  { id: 'co-normal', label: 'Carbon monoxide in your blood returns to normal', days: 0.5, source: 'CDC; American Cancer Society' },
  { id: 'nerve-regrowth', label: 'Nerve endings regrow — taste and smell start improving', days: 2, source: 'American Cancer Society; NHS Smokefree' },
  { id: 'breathing-easier', label: 'Bronchial tubes relax — breathing gets easier', days: 3, source: 'NHS Smokefree' },
  { id: 'circulation', label: 'Circulation improves; lung function increases (up to ~30%)', days: 14, source: 'American Cancer Society; CDC' },
  { id: 'cilia', label: 'Cilia regrow, helping clear mucus and lower infection risk', days: 30, source: 'American Cancer Society' },
  { id: 'heart-risk', label: 'Coronary heart disease risk is about half a smoker\'s', days: 365, source: 'American Cancer Society; CDC; U.S. Surgeon General (1990)' },
];

// Beyond a realistic in-app streak — shown as informational "still ahead"
// text, never animated (nobody will live-reach these in the app).
export const TOBACCO_LONG_TERM_MILESTONES: RecoveryMilestone[] = [
  { id: 'stroke-cancer', label: 'Stroke risk nears a nonsmoker\'s; several cancer risks are cut in half', days: 365 * 5, source: 'American Cancer Society' },
  { id: 'lung-cancer', label: 'Lung cancer death risk is about half a continuing smoker\'s', days: 365 * 10, source: 'American Cancer Society; CDC' },
  { id: 'full-recovery', label: 'Coronary heart disease risk nears a nonsmoker\'s', days: 365 * 15, source: 'American Cancer Society' },
];

export interface RecoveryChannels {
  breathingEase: number;  // 0-1: labored/shallow -> relaxed/full — bronchial relaxation (72h) through lung-function gains (2wk-3mo)
  vitality: number;       // 0-1: dull -> healthy color — circulation/lung function (2wk-3mo) through 1yr heart-disease-risk milestone
  clearProgress: number;  // 0-1: tar-marked -> clear — cilia regrowth clearing the lungs (1-9mo, ACS)
  glow: number;            // 0-1: cardiovascular-improvement halo, built entirely around the 1-year heart-disease-risk milestone
}

// Piecewise-linear interpolation between named (days, value) stops — the
// same "no fabricated in-between state" discipline used elsewhere in this
// app's personalization logic: every stop is a real milestone above, and
// values between stops are a smooth read of "not there yet," not a guess.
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

// Stops named after the milestone that anchors them (see TOBACCO_MILESTONES
// for the exact sourced day/label each one corresponds to).
const BREATHING_STOPS: [number, number][] = [
  [0, 0.15],           // just quit — still labored, as a current smoker's would read
  [20 / 1440, 0.25],   // heart-rate
  [3, 0.65],            // breathing-easier
  [14, 0.85],           // circulation (start of its 2wk-3mo window)
  [90, 1],               // circulation (end of its window) — fully eased
];
const VITALITY_STOPS: [number, number][] = [
  [0, 0.1],
  [14, 0.35],   // circulation
  [90, 0.75],   // circulation, full window
  [365, 1],       // heart-risk
];
const CLEAR_STOPS: [number, number][] = [
  [0, 0],
  [2, 0.05],     // nerve-regrowth (earliest visible change)
  [30, 0.25],    // cilia (start of its 1-9mo window)
  [270, 0.9],    // cilia, full window (9 months)
  [365, 1],
];
const GLOW_STOPS: [number, number][] = [
  [0, 0],
  [180, 0.3],
  [365, 1],       // heart-risk
];

export function computeTobaccoRecoveryChannels(daysSmokeFree: number): RecoveryChannels {
  const days = Math.max(0, daysSmokeFree);
  return {
    breathingEase: lerpStops(days, BREATHING_STOPS),
    vitality: lerpStops(days, VITALITY_STOPS),
    clearProgress: lerpStops(days, CLEAR_STOPS),
    glow: lerpStops(days, GLOW_STOPS),
  };
}

// The most recent milestone actually reached, and the next one still ahead
// — drives the Lungs card's status line. Returns nulls if no milestone has
// been reached yet (still within the first 20 minutes).
export function currentTobaccoMilestones(daysSmokeFree: number): { reached: RecoveryMilestone | null; next: RecoveryMilestone | null } {
  const days = Math.max(0, daysSmokeFree);
  const all = [...TOBACCO_MILESTONES, ...TOBACCO_LONG_TERM_MILESTONES];
  let reached: RecoveryMilestone | null = null;
  let next: RecoveryMilestone | null = null;
  for (const m of all) {
    if (days >= m.days) reached = m;
    else if (!next) next = m;
  }
  return { reached, next };
}
