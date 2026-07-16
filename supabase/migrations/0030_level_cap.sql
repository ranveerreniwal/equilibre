-- ============================================================================
-- Équilibre — Level Cap + Curve Rescale (Migration 0030)
-- ----------------------------------------------------------------------------
-- Two changes to public.level_for_xp(), kept byte-for-byte in lockstep with
-- lib/xp.ts (same iterative integer algorithm, not a mathematically-
-- equivalent-but-different closed form), so client and server can never
-- disagree at a boundary XP value:
--
--   1. Rescaled the curve from 800 + 150*(n-1) to 60 + 10*(n-1). The old
--      curve put level 100 at 806,850 cumulative XP — 5.5 years even
--      sustaining award_xp()'s existing 400 XP/day hard cap every single
--      day forever (0008_petals_economy.sql), 9-15 years at a realistic
--      daily pace. The new curve puts level 100 at 54,450 XP: reachable in
--      roughly 0.75-1 year of consistent real use.
--   2. Capped at level 100 (v_max_level) — the loop simply stops advancing
--      once it gets there, same as lib/xp.ts's levelProgress(). There is no
--      level 101; XP earned past the level-100 threshold still accumulates
--      (profiles.xp keeps counting up, badges/reports can still use it) but
--      no longer changes the reported level.
-- ============================================================================

create or replace function public.level_for_xp(p_xp int)
returns int
language plpgsql
immutable
as $$
declare
  v_level int := 1;
  v_max_level constant int := 100;
  v_remaining int := greatest(0, p_xp);
  v_cost int;
begin
  loop
    exit when v_level >= v_max_level;
    v_cost := 60 + 10 * (v_level - 1);
    exit when v_remaining < v_cost;
    v_remaining := v_remaining - v_cost;
    v_level := v_level + 1;
  end loop;
  return v_level;
end;
$$;
