-- ============================================================================
-- Équilibre — Level Curve (Migration 0014)
-- ----------------------------------------------------------------------------
-- Server-side mirror of lib/xp.ts's level curve: level n -> n+1 costs
-- 800 + 150*(n-1) XP. Same iterative integer algorithm as the TS version (not
-- a mathematically-equivalent-but-different closed form) so the two can never
-- disagree at a boundary XP value. Any server-side logic that needs a user's
-- level (badge conditions computed in SQL, future reports, etc.) should call
-- this instead of re-deriving its own formula.
-- ============================================================================

create or replace function public.level_for_xp(p_xp int)
returns int
language plpgsql
immutable
as $$
declare
  v_level int := 1;
  v_remaining int := greatest(0, p_xp);
  v_cost int;
begin
  loop
    v_cost := 800 + 150 * (v_level - 1);
    exit when v_remaining < v_cost;
    v_remaining := v_remaining - v_cost;
    v_level := v_level + 1;
  end loop;
  return v_level;
end;
$$;
