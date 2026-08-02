// ============================================================================
// lib/recovery/vapingTimeline.ts — real, published vaping/nicotine-cessation
// recovery milestones, and the arithmetic that turns "days vape-free" into
// the visual channels lib/recovery/Lungs.tsx animates (vaping variant).
// ----------------------------------------------------------------------------
// Deliberately NOT a copy of tobaccoTimeline.ts's milestones. Vaping doesn't
// involve combustion, so smoking-specific claims there (carbon monoxide
// clearing, tar/cilia regrowth, the 10-year lung-cancer-risk figure) don't
// carry over and aren't reused here. Published research specifically on
// e-cigarette/vaping cessation is also genuinely thinner than the
// decades-deep smoking-cessation literature (Truth Initiative's own review
// of quitting benefits notes "research on vaping cessation benefits remains
// limited") — this list is intentionally shorter than TOBACCO_MILESTONES
// rather than padded out with numbers that don't have real backing.
//
// What IS well established either way is nicotine's own pharmacology
// (withdrawal timeline, acute cardiovascular effects), since that's the same
// molecule regardless of delivery method — those milestones below are
// sourced to nicotine-withdrawal literature generally, not vaping-specific
// studies, and phrased accordingly.
//
// Sources: Truth Initiative ("A breath of fresh air: the immediate benefits
// of quitting smoking or vaping nicotine"), Cleveland Clinic ("Nicotine
// Withdrawal"), American Lung Association.
// ============================================================================

export interface RecoveryMilestone {
  id: string;
  label: string;
  days: number; // threshold, in days since your last vape (fractional for sub-day ones)
  source: string;
}

export const VAPING_MILESTONES: RecoveryMilestone[] = [
  { id: 'nicotine-dropping', label: 'Nicotine levels in your blood start dropping', days: 2 / 24, source: 'Cleveland Clinic' },
  { id: 'heart-normalizing', label: 'Heart rate and blood pressure begin returning to normal', days: 20 / 1440, source: 'Truth Initiative' },
  { id: 'withdrawal-peak', label: 'Withdrawal peaks around now — cravings and irritability start easing from here', days: 3, source: 'Cleveland Clinic' },
  { id: 'breathing-easier', label: 'Circulation and lung function start improving; breathing feels easier', days: 14, source: 'Truth Initiative; American Lung Association' },
  { id: 'withdrawal-eases', label: 'Cravings and irritability have substantially eased for most people', days: 28, source: 'Cleveland Clinic' },
  { id: 'heart-risk', label: 'Your long-term cardiovascular risk keeps falling the longer you stay nicotine-free', days: 365, source: 'Truth Initiative' },
];

export interface VapingRecoveryChannels {
  breathingEase: number; // 0-1: labored/craving-tight -> relaxed/full — withdrawal peak (3d) through breathing-easier (2wk)
  vitality: number;      // 0-1: depleted -> steady — withdrawal easing (4wk) through the 1yr cardiovascular milestone
  glow: number;           // 0-1: achievement halo, built around the 1-year milestone
}

// Same piecewise-linear interpolation discipline as tobaccoTimeline.ts —
// every stop is one of the real milestones above; nothing between them is
// guessed beyond a smooth read of "not there yet."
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

const BREATHING_STOPS: [number, number][] = [
  [0, 0.2],
  [20 / 1440, 0.3],  // heart-normalizing
  [3, 0.55],          // withdrawal-peak passing
  [14, 0.9],          // breathing-easier
  [28, 1],
];
const VITALITY_STOPS: [number, number][] = [
  [0, 0.15],
  [3, 0.4],    // withdrawal-peak passing
  [14, 0.7],   // breathing-easier
  [28, 0.85],  // withdrawal-eases
  [365, 1],     // heart-risk
];
const GLOW_STOPS: [number, number][] = [
  [0, 0],
  [180, 0.3],
  [365, 1],   // heart-risk
];

export function computeVapingRecoveryChannels(daysVapeFree: number): VapingRecoveryChannels {
  const days = Math.max(0, daysVapeFree);
  return {
    breathingEase: lerpStops(days, BREATHING_STOPS),
    vitality: lerpStops(days, VITALITY_STOPS),
    glow: lerpStops(days, GLOW_STOPS),
  };
}

// The most recent milestone actually reached, and the next one still ahead
// — drives the Lungs card's status line. Mirrors tobaccoTimeline.ts's
// currentTobaccoMilestones exactly.
export function currentVapingMilestones(daysVapeFree: number): { reached: RecoveryMilestone | null; next: RecoveryMilestone | null } {
  const days = Math.max(0, daysVapeFree);
  let reached: RecoveryMilestone | null = null;
  let next: RecoveryMilestone | null = null;
  for (const m of VAPING_MILESTONES) {
    if (days >= m.days) reached = m;
    else if (!next) next = m;
  }
  return { reached, next };
}
