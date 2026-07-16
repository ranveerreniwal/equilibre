// ============================================================================
// lib/recovery/technologyTimeline.ts — real, published findings on what
// improves with reduced screen use, and the arithmetic that turns "days
// below your own average" into the channels lib/recovery/Moon.tsx animates.
// ----------------------------------------------------------------------------
// Technology has no equivalent of tobacco's or alcohol's physiology — no
// organ is being damaged and regenerating on a documented clock, and there
// is no CDC/ACS/NIAAA-style canonical timeline for "screen time recovery."
// This deliberately does NOT use a body-healing metaphor for that reason —
// see lib/recovery/Moon.tsx. What follows is scoped to three specific,
// real, cited findings, nothing broader:
//   - Chang AM, Aeschbach D, Duffy JF, Czeisler CA. "Evening use of
//     light-emitting eReaders negatively affects sleep, circadian timing,
//     and next-morning alertness." PNAS 2015;112(4):1232-1237. An acute,
//     fast-reversing effect — melatonin timing and sleep onset improve
//     within days of reduced evening screen exposure, not months.
//   - American Academy of Ophthalmology's digital-eye-strain (computer
//     vision syndrome) guidance, incl. the 20-20-20 rule — symptoms ease
//     within days of reduced use.
//   - Hunt MG, Marx R, Lipson C, Young J. "No More FOMO: Limiting Social
//     Media Decreases Loneliness and Depression." Journal of Social and
//     Clinical Psychology 2018;37(10):751-768. A 3-week (21-day)
//     intervention capping social media at ~30 min/day measurably reduced
//     loneliness and depressive symptoms in college students — the slowest
//     of the three, and the endpoint this file uses is the study's own
//     21-day window, not an invented extension past it.
// ============================================================================

import { RecoveryMilestone } from './tobaccoTimeline';

export const TECHNOLOGY_MILESTONES: RecoveryMilestone[] = [
  { id: 'eye-strain', label: 'Digital eye strain (dryness, headaches) begins easing', days: 2, source: 'American Academy of Ophthalmology (20-20-20 guidance)' },
  { id: 'melatonin', label: 'Evening melatonin timing starts recovering', days: 3, source: 'Chang, Aeschbach, Duffy, Czeisler, PNAS 2015' },
  { id: 'sleep', label: 'Sleep onset and next-morning alertness improve', days: 7, source: 'Chang et al., PNAS 2015' },
  { id: 'mood', label: 'Loneliness and low mood measurably ease with sustained lower use', days: 21, source: 'Hunt, Marx, Lipson, Young, J. Social and Clinical Psychology 2018' },
];

export interface MoonRecoveryChannels {
  restEase: number;     // 0-1: dull/cloudy -> clear, warm moon color — melatonin timing (3d) through sleep onset/alertness (7d)
  eyeEase: number;      // 0-1: strain shadow clearing — digital eye strain easing (2d)
  clarityGlow: number;  // 0-1: stars appearing + ambient glow — mood/loneliness improvement over the Hunt et al. 21-day window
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

const REST_STOPS: [number, number][] = [[0, 0.2], [3, 0.6], [7, 1]];
const EYE_STOPS: [number, number][] = [[0, 0.15], [2, 0.7], [5, 1]];
const CLARITY_STOPS: [number, number][] = [[0, 0], [7, 0.3], [21, 1]];

export function computeTechnologyRecoveryChannels(daysBelowAverage: number): MoonRecoveryChannels {
  const days = Math.max(0, daysBelowAverage);
  return {
    restEase: lerpStops(days, REST_STOPS),
    eyeEase: lerpStops(days, EYE_STOPS),
    clarityGlow: lerpStops(days, CLARITY_STOPS),
  };
}

export function currentTechnologyMilestones(daysBelowAverage: number): { reached: RecoveryMilestone | null; next: RecoveryMilestone | null } {
  const days = Math.max(0, daysBelowAverage);
  let reached: RecoveryMilestone | null = null;
  let next: RecoveryMilestone | null = null;
  for (const m of TECHNOLOGY_MILESTONES) {
    if (days >= m.days) reached = m;
    else if (!next) next = m;
  }
  return { reached, next };
}

// No quitDate or free/drink log here — screen time isn't abstinence, it's
// staying below your own recent average (same comparison app/screen.tsx
// already shows via its "below your average" delta). A day only counts if
// it's actually logged and actually below that average; an unlogged day
// breaks the streak exactly like alcohol's currentAlcoholFreeStreak — never
// assumed good. rollingAvg is the app's own already-computed average (or
// null with too little history to have one yet, in which case there's no
// honest basis for a streak at all).
export function currentReducedUseStreak(
  logs: Record<string, number>,
  rollingAvg: number | null,
  now: Date = new Date(),
): number {
  if (rollingAvg == null) return 0;
  let streak = 0;
  for (let i = 0; ; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const mins = logs[key];
    if (mins === undefined || mins >= rollingAvg) break;
    streak++;
  }
  return streak;
}
