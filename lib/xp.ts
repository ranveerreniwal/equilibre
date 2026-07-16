// ============================================================================
// lib/xp.ts — single source of truth for the XP level curve.
// ----------------------------------------------------------------------------
// XP-per-level grows each level: level n -> n+1 costs LEVEL_BASE_XP +
// LEVEL_XP_STEP * (n-1) (60, 70, 80, 90, ...), capped at MAX_LEVEL — no level
// beyond it exists. Mirrored EXACTLY — same iterative integer algorithm, no
// floating point, same cap — in the SQL function public.level_for_xp()
// (supabase/migrations/0014_level_curve.sql, recapped in 0030_level_cap.sql),
// so the server and client can never disagree at a boundary XP value.
//
// Rescaled from the original 800/150 curve, which put level 100 at 806,850
// cumulative XP — 5.5 years even sustaining the server's 400 XP/day hard cap
// every single day forever, 9-15 years at a realistic daily pace. Chosen
// base/step puts level 100 at 54,450 XP: reachable in roughly 0.75-1 year of
// consistent real use (400/day cap sustained: ~0.37yr; realistic 150-200/day
// average: ~0.75-1yr) — a genuine long-term goal, not a decade-long one.
//
// This used to be three independent hardcodes of a flat "2000 XP/level"
// formula (profile.tsx, study.tsx, lib/badges.ts) that had already drifted
// apart in spirit even though the numbers still matched by coincidence.
// Every level computation in the app should import from here.
// ============================================================================

export const LEVEL_BASE_XP = 60;
export const LEVEL_XP_STEP = 10;
export const MAX_LEVEL = 100;

// XP required to go from level n to level n+1. Not meaningful at/beyond
// MAX_LEVEL — there is no next level to size.
export function xpForLevelUp(n: number): number {
  return LEVEL_BASE_XP + LEVEL_XP_STEP * (n - 1);
}

// Level for a given XP total. Level 1 starts at 0 XP. Never exceeds MAX_LEVEL.
export function levelForXp(xp: number): number {
  return levelProgress(xp).level;
}

// Level, XP already earned into that level, and the XP span of that level —
// everything a progress bar needs, computed once. Stops advancing at
// MAX_LEVEL: `maxed` tells the UI to show a "max level" state instead of a
// progress bar (into/span are set to a safe 0/1 rather than left to compute
// a meaningless or NaN percentage).
export function levelProgress(xp: number): { level: number; into: number; span: number; maxed: boolean } {
  let level = 1;
  let remaining = Math.max(0, xp);
  while (level < MAX_LEVEL && remaining >= xpForLevelUp(level)) {
    remaining -= xpForLevelUp(level);
    level += 1;
  }
  const maxed = level >= MAX_LEVEL;
  return maxed
    ? { level, into: 0, span: 1, maxed: true }
    : { level, into: remaining, span: xpForLevelUp(level), maxed: false };
}

// Total cumulative XP needed to REACH a given level (level 1 = 0 XP). Clamped
// to MAX_LEVEL — there's no such thing as "the level past the cap."
export function cumulativeXpForLevel(targetLevel: number): number {
  let level = 1;
  let total = 0;
  const target = Math.min(targetLevel, MAX_LEVEL);
  while (level < target) {
    total += xpForLevelUp(level);
    level += 1;
  }
  return total;
}
