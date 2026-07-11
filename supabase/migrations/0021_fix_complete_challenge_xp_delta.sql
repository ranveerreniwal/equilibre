-- ============================================================================
-- Équilibre — Fix complete_challenge()'s XP delta (Migration 0021)
-- ----------------------------------------------------------------------------
-- Caught via live verification after 0014-0020 were applied: award_xp()
-- returns the caller's NEW TOTAL xp (see 0008: "returning xp into v_new"),
-- not the delta actually granted. _complete_challenge_core (0018) treated
-- that return value AS the delta — stored it straight into
-- challenges.xp_awarded and returned it to the client for the "+N XP" toast.
--
-- Observed live: profiles.xp was 11 (1 + 10 from an unrelated win award),
-- a challenge completion computed v_award=15, award_xp returned 26 (the new
-- total, 11+15), and complete_challenge reported "+26 XP" / stored
-- xp_awarded=26 instead of the real delta, 15.
--
-- Fix: capture xp before calling award_xp, diff against the total it
-- returns to get the real delta. No schema change, just correct arithmetic.
-- ============================================================================

create or replace function public._complete_challenge_core(p_challenge_id uuid, p_reflection jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
  v_count_today int;
  v_base_xp int;
  v_day_awarded int;
  v_room int;
  v_award int;
  v_xp_before int;
  v_xp_after int;
  v_actual int;
begin
  select count(*) into v_count_today
  from public.challenges
  where user_id = auth.uid() and completed_at is not null and completed_at >= v_day_start;

  v_base_xp := case v_count_today
    when 0 then 15 when 1 then 12 when 2 then 9 when 3 then 6 else 3
  end;

  select coalesce(sum(xp_awarded), 0) into v_day_awarded
  from public.challenges
  where user_id = auth.uid() and completed_at >= v_day_start;

  v_room := greatest(0, 60 - v_day_awarded); -- CHALLENGE_XP_DAILY_CAP = 60
  v_award := least(v_base_xp, v_room);

  if v_award > 0 then
    select xp into v_xp_before from public.profiles where id = auth.uid();
    select public.award_xp(v_award, 'challenge') into v_xp_after;
    v_actual := v_xp_after - v_xp_before; -- award_xp returns the new TOTAL, not the delta
  else
    v_actual := 0;
  end if;

  update public.challenges
  set completed_at = now(), reflection = p_reflection, xp_awarded = v_actual
  where id = p_challenge_id;

  return v_actual;
end;
$$;
