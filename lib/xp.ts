// ============================================================================
// lib/xp.ts — single source of truth for the XP level curve.
// ----------------------------------------------------------------------------
// XP-per-level grows each level: level n -> n+1 costs LEVEL_BASE_XP +
// LEVEL_XP_STEP * (n-1) (800, 950, 1100, 1250, ...). Mirrored EXACTLY — same
// iterative integer algorithm, no floating point — in the SQL function
// public.level_for_xp() (supabase/migrations/0014_level_curve.sql), so the
// server and client can never disagree at a boundary XP value.
//
// This used to be three independent hardcodes of a flat "2000 XP/level"
// formula (profile.tsx, study.tsx, lib/badges.ts) that had already drifted
// apart in spirit even though the numbers still matched by coincidence.
// Every level computation in the app should import from here.
// ============================================================================

export const LEVEL_BASE_XP = 800;
export const LEVEL_XP_STEP = 150;

// XP required to go from level n to level n+1.
export function xpForLevelUp(n: number): number {
  return LEVEL_BASE_XP + LEVEL_XP_STEP * (n - 1);
}

// Level for a given XP total. Level 1 starts at 0 XP.
export function levelForXp(xp: number): number {
  return levelProgress(xp).level;
}

// Level, XP already earned into that level, and the XP span of that level —
// everything a progress bar needs, computed once.
export function levelProgress(xp: number): { level: number; into: number; span: number } {
  let level = 1;
  let remaining = Math.max(0, xp);
  while (remaining >= xpForLevelUp(level)) {
    remaining -= xpForLevelUp(level);
    level += 1;
  }
  return { level, into: remaining, span: xpForLevelUp(level) };
}

// Total cumulative XP needed to REACH a given level (level 1 = 0 XP).
export function cumulativeXpForLevel(targetLevel: number): number {
  let level = 1;
  let total = 0;
  while (level < targetLevel) {
    total += xpForLevelUp(level);
    level += 1;
  }
  return total;
}
