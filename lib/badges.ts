// ============================================================================
// lib/badges.ts — achievement definitions + unlock evaluation.
// ----------------------------------------------------------------------------
// The exact 22 badges from ORIGINAL.html's BADGE_META/BADGE_CONDITIONS
// (verbatim keys, titles, categories, thresholds — not an invented set).
// `cat` matches the same 5 focus-area keys used everywhere else in the app
// (tobacco/alcohol/mind/study/screen), so badge visibility can filter by the
// user's onboarding selection the same way Home's tiles do; '' means
// universal (always visible, not tied to one focus area).
//
// A small, deliberate set of exceptions below, each explicitly approved to
// break from the verbatim-port rule above:
// - `firstcheckin` (beta feedback, Aug 2026): every other badge is either
//   area-specific or needs several occurrences before it fires, so a
//   brand-new user could go their entire first day without unlocking
//   anything. This guarantees every user gets a real unlock on day 1.
// - `legendaryhatcher`/`neonmaker`/`trader` (gamification-coherence review,
//   Aug 2026): the badge system previously had zero awareness of the Pets
//   system — hatching a Legendary, combining to Neon, or completing a trade
//   earned nothing here despite being real accomplishments.
// ============================================================================

import { levelForXp, cumulativeXpForLevel } from './xp';

// 'vaping' added for type-consistency with the rest of the app (Home's
// tiles, report.tsx, onboarding) — no BADGES entry uses it below, since
// this file's 22 badges stay an exact, verbatim port of ORIGINAL.html's
// set per the header above, not a place to invent new ones.
export type Focus = 'tobacco' | 'alcohol' | 'vaping' | 'mind' | 'study' | 'screen' | '';

export interface BadgeDef {
  key: string;
  name: string;
  glyph: string;
  focus: Focus;
  how: string;
  target: number;
  progress: (s: BadgeStats) => number; // raw count toward target, NOT a percent
  earned: (s: BadgeStats) => boolean;
}

export interface BadgeStats {
  xp: number;
  streak: number;
  checkins: number;
  wins: number;
  journalEntries: number;
  posts: number;
  breathingSessions: number;
  valuesSet: boolean;
  lettersSealed: number;
  accessoriesOwned: number;
  moodCount: number;
  focusSessions: number;
  wheelSpins: number;
  grassMissions: number;
  tobaccoDays: number;
  alcoholFreeDays: number;
  vapeFreeDays: number;
  petalsEarnedTotal: number;
  verifiedGoals: number;
  monthCheckins: number;
  monthJournalEntries: number;
  monthWins: number;
  monthBreathingSessions: number;
  // Gamification-coherence review, Aug 2026 — badges previously had no
  // Pets-system fields at all (see lib/actions.ts's loadBadgeStats).
  legendaryPetsHatched: number;
  neonPets: number;
  tradesCompleted: number;
  shinyPetsHatched: number;
  // pets-worlds Phase 4 (migration 0080) — distinct species owned per world,
  // 0-8 / 0-3 / 0-3. See lib/actions.ts's loadBadgeStats for how these are
  // computed (distinct owned species_key values intersected against each
  // world's static roster).
  meadowSpeciesOwned: number;
  coralCoveSpeciesOwned: number;
  mistwoodSpeciesOwned: number;
  nightOwlEarned: boolean;
  // Badge keys previously recorded server-side (migration 0024) — once a
  // badge's live condition has been true once, it stays earned even if the
  // local stat that triggered it is later cleared or edited.
  earnedBadgeKeys: Set<string>;
}

// A core badge (NOT the rotating seasonal one, which is intentionally
// month-scoped and never permanently recorded) is earned if its live
// condition is true right now, OR it was durably recorded server-side.
export function isEarned(b: BadgeDef, stats: BadgeStats): boolean {
  return b.earned(stats) || stats.earnedBadgeKeys.has(b.key);
}

export const BADGES: BadgeDef[] = [
  // See header comment — the one deliberate non-ORIGINAL.html addition,
  // guaranteeing every new user unlocks something on day 1.
  { key: 'firstcheckin', name: 'First check-in', glyph: '🌱', focus: '', how: 'Complete your very first check-in.', target: 1, progress: s => (s.streak >= 1 ? 1 : 0), earned: s => s.streak >= 1 },
  { key: 'streak7', name: '7-day streak', glyph: '🔥', focus: '', how: 'Keep a daily streak going for 7 days.', target: 7, progress: s => s.streak, earned: s => s.streak >= 7 },
  { key: 'smokefree7', name: 'Smoke-free week', glyph: '🚭', focus: 'tobacco', how: 'Stay tobacco-free for 7 days in a row.', target: 7, progress: s => s.tobaccoDays, earned: s => s.tobaccoDays >= 7 },
  { key: 'moodmaster', name: 'Mood master', glyph: '🧠', focus: 'mind', how: 'Log your mood on 5 different occasions.', target: 5, progress: s => s.moodCount, earned: s => s.moodCount >= 5 },
  // Counts study goals completed by actually answering the task-specific
  // verification questions (lib/useTaskVerification.tsx), not by using
  // "Skip these questions" — same honesty framing as everywhere else in
  // this app: "verified" means you engaged with the check, not that AI
  // confirmed anything.
  { key: 'studystar', name: 'Study star', glyph: '⭐', focus: 'study', how: 'Verify 3 study goals by answering the check-in questions.', target: 3, progress: s => s.verifiedGoals, earned: s => s.verifiedGoals >= 3 },
  { key: 'grasstoucher', name: 'Grass toucher', glyph: '🌿', focus: 'screen', how: 'Complete a touch-grass / outdoor mission.', target: 1, progress: s => s.grassMissions, earned: s => s.grassMissions >= 1 },
  { key: 'kindsoul', name: 'Kind soul', glyph: '💗', focus: '', how: 'Post support in the community once.', target: 1, progress: s => s.posts, earned: s => s.posts >= 1 },
  { key: 'journalkeeper', name: 'Journal keeper', glyph: '📔', focus: 'mind', how: 'Write 5 journal entries.', target: 5, progress: s => s.journalEntries, earned: s => s.journalEntries >= 5 },
  { key: 'wheelspinner', name: 'Wheel spinner', glyph: '🎡', focus: 'study', how: 'Spin the study wheel 3 times.', target: 3, progress: s => s.wheelSpins, earned: s => s.wheelSpins >= 3 },
  { key: 'focusfinisher', name: 'Focus finisher', glyph: '⏱️', focus: 'study', how: 'Finish at least one focus timer session.', target: 1, progress: s => s.focusSessions, earned: s => s.focusSessions >= 1 },
  { key: 'streak30', name: '30-day streak', glyph: '🌟', focus: '', how: 'Keep a daily streak going for 30 days.', target: 30, progress: s => s.streak, earned: s => s.streak >= 30 },
  // Long-streak identity tier, one rung above the existing 7/30-day badges —
  // once earned, isEarned()'s earnedBadgeKeys check keeps it forever even
  // after the streak that triggered it eventually breaks, same as every
  // other badge here (see that function's own comment) — so unlike a plain
  // stat display, this is a durable "you are someone who did this" marker.
  { key: 'streak100', name: '100-day streak', glyph: '💯', focus: '', how: 'Keep a daily streak going for 100 days.', target: 100, progress: s => s.streak, earned: s => s.streak >= 100 },
  { key: 'streak365', name: 'One year strong', glyph: '👑', focus: '', how: 'Keep a daily streak going for a full year.', target: 365, progress: s => s.streak, earned: s => s.streak >= 365 },
  { key: 'allbalanced', name: 'All 5 balanced', glyph: '🏆', focus: '', how: 'Make progress in all five focus areas.', target: 1, progress: s => (s.tobaccoDays >= 1 && s.alcoholFreeDays >= 1 && s.moodCount >= 1 && s.focusSessions >= 1 ? 1 : 0), earned: s => s.tobaccoDays >= 1 && s.alcoholFreeDays >= 1 && s.moodCount >= 1 && s.focusSessions >= 1 },
  { key: 'nightowl', name: 'Night owl', glyph: '🌙', focus: '', how: 'Use the app late at night (11 PM–5 AM).', target: 1, progress: s => (s.nightOwlEarned ? 1 : 0), earned: s => s.nightOwlEarned },
  { key: 'smokefree30', name: '30 days smoke-free', glyph: '🚭', focus: 'tobacco', how: 'Stay tobacco-free for 30 days.', target: 30, progress: s => s.tobaccoDays, earned: s => s.tobaccoDays >= 30 },
  { key: 'drymonth', name: 'Dry month', glyph: '💧', focus: 'alcohol', how: 'Log 30 alcohol-free days.', target: 30, progress: s => s.alcoholFreeDays, earned: s => s.alcoholFreeDays >= 30 },
  { key: 'firststep', name: 'First step', glyph: '👣', focus: 'alcohol', how: 'Log your first alcohol-free day.', target: 1, progress: s => s.alcoholFreeDays, earned: s => s.alcoholFreeDays >= 1 },
  { key: 'deepworker', name: 'Deep worker', glyph: '🧑‍💻', focus: 'study', how: 'Finish 10 focus sessions.', target: 10, progress: s => s.focusSessions, earned: s => s.focusSessions >= 10 },
  { key: 'reflective', name: 'Reflective', glyph: '🪞', focus: 'mind', how: 'Write 15 journal entries.', target: 15, progress: s => s.journalEntries, earned: s => s.journalEntries >= 15 },
  { key: 'moodtracker', name: 'Mood tracker', glyph: '📈', focus: 'mind', how: 'Log your mood 20 times.', target: 20, progress: s => s.moodCount, earned: s => s.moodCount >= 20 },
  { key: 'explorer', name: 'Outdoor explorer', glyph: '🧭', focus: 'screen', how: 'Complete 5 outdoor missions.', target: 5, progress: s => s.grassMissions, earned: s => s.grassMissions >= 5 },
  { key: 'supporter', name: 'Community pillar', glyph: '🤝', focus: '', how: 'Post 10 times in the community.', target: 10, progress: s => s.posts, earned: s => s.posts >= 10 },
  // Threshold recomputed from lib/xp.ts's level curve (not ORIGINAL.html's
  // flat 2,000/level figure) — this badge changing when the curve changes is
  // the point, not a fidelity slip.
  { key: 'centurion', name: 'Level 5 reached', glyph: '💯', focus: '', how: `Reach Level 5 (${cumulativeXpForLevel(5).toLocaleString()} XP).`, target: cumulativeXpForLevel(5), progress: s => s.xp, earned: s => levelForXp(s.xp) >= 5 },
  { key: 'collector', name: 'Petal collector', glyph: '🌸', focus: '', how: 'Earn 2,000 Petals in total.', target: 2000, progress: s => s.petalsEarnedTotal, earned: s => s.petalsEarnedTotal >= 2000 },
  // See header comment — gamification-coherence review, Aug 2026: badges
  // previously had zero awareness of the Pets system.
  { key: 'legendaryhatcher', name: 'Legendary hatcher', glyph: '✨', focus: '', how: 'Hatch a Legendary pet.', target: 1, progress: s => s.legendaryPetsHatched, earned: s => s.legendaryPetsHatched >= 1 },
  { key: 'neonmaker', name: 'Neon maker', glyph: '🌈', focus: '', how: 'Combine four matching Full Grown pets into a Neon.', target: 1, progress: s => s.neonPets, earned: s => s.neonPets >= 1 },
  { key: 'trader', name: 'Trader', glyph: '🔄', focus: '', how: 'Complete your first pet trade.', target: 1, progress: s => s.tradesCompleted, earned: s => s.tradesCompleted >= 1 },
  { key: 'shinyhunter', name: 'Shiny hunter', glyph: '💎', focus: '', how: 'Hatch a Shiny pet (1-in-16 odds on any egg).', target: 1, progress: s => s.shinyPetsHatched, earned: s => s.shinyPetsHatched >= 1 },
  // World-completion badges (pets-worlds Phase 4, migration 0080) — one per
  // world, own every built species in it. Not data-driven (unlike species
  // themselves): a new world still needs one new entry here + one new
  // record_badge_earned() case, the same small, accepted hand-sync cost as
  // every other badge addition — worlds are added far less often than
  // species, so this doesn't hit the scaling problem migration 0077 solved.
  { key: 'meadowComplete', name: 'Meadow complete', glyph: '🌼', focus: '', how: 'Own every Meadow species.', target: 8, progress: s => s.meadowSpeciesOwned, earned: s => s.meadowSpeciesOwned >= 8 },
  { key: 'coralCoveComplete', name: 'Coral Cove complete', glyph: '🐚', focus: '', how: 'Own every Coral Cove species.', target: 3, progress: s => s.coralCoveSpeciesOwned, earned: s => s.coralCoveSpeciesOwned >= 3 },
  { key: 'mistwoodComplete', name: 'Mistwood complete', glyph: '🌙', focus: '', how: 'Own every Mistwood species.', target: 3, progress: s => s.mistwoodSpeciesOwned, earned: s => s.mistwoodSpeciesOwned >= 3 },
];

export function isNight(): boolean {
  const h = new Date().getHours();
  return h >= 23 || h < 5;
}

// ----------------------------------------------------------------------------
// Seasonal badges — unlocked once all 22 core badges are earned (prestige).
// One is "in season" per calendar month, cycling through this small pool
// (real month-scoped counts, added to loadBadgeStats in migration-free
// server queries — see lib/actions.ts) rather than 12 bespoke one-off
// conditions. The point isn't the exact theme, it's that there's always a
// live, real, currently-resettable target for someone who's finished the
// core set — this month's count is 0 again on the 1st, same mechanic every
// time, new deadline every month.
// ----------------------------------------------------------------------------
export interface SeasonalBadgeDef {
  key: string;
  name: string;
  glyph: string;
  how: string;
  target: number;
  progress: (s: BadgeStats) => number;
  earned: (s: BadgeStats) => boolean;
}

const SEASONAL_TEMPLATES: SeasonalBadgeDef[] = [
  { key: 'seasonal_checkin', name: "This Month's Check-Ins", glyph: '🗓️', how: 'Check in 15 times this month.', target: 15, progress: s => s.monthCheckins, earned: s => s.monthCheckins >= 15 },
  { key: 'seasonal_journal', name: "This Month's Reflections", glyph: '📝', how: 'Write 8 journal entries this month.', target: 8, progress: s => s.monthJournalEntries, earned: s => s.monthJournalEntries >= 8 },
  { key: 'seasonal_wins', name: "This Month's Wins", glyph: '🏅', how: 'Log 10 wins this month.', target: 10, progress: s => s.monthWins, earned: s => s.monthWins >= 10 },
  { key: 'seasonal_breathe', name: "This Month's Calm", glyph: '🌬️', how: 'Complete 6 breathing sessions this month.', target: 6, progress: s => s.monthBreathingSessions, earned: s => s.monthBreathingSessions >= 6 },
];

export function currentSeasonalBadge(): SeasonalBadgeDef {
  return SEASONAL_TEMPLATES[new Date().getMonth() % SEASONAL_TEMPLATES.length];
}

export const FOCUS_LABELS: Record<Focus | 'all', string> = {
  all: 'All',
  tobacco: 'Tobacco',
  alcohol: 'Alcohol',
  vaping: 'Vaping',
  mind: 'Emotional wellbeing',
  study: 'Academics',
  screen: 'Technology',
  '': 'General',
};
