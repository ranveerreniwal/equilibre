-- ============================================================================
-- Équilibre — Challenge Completion: reflection required + anti-farming (0017)
-- ----------------------------------------------------------------------------
-- The ONLY way to complete a manual-kind challenge and earn its XP. Requires
-- a non-empty reflection answer (the 1-2 tap chips the client collects),
-- stores it for the weekly report, and applies two layers of anti-farming:
--
--   1. Diminishing returns per challenge completed today: 15/12/9/6 XP for
--      the 1st-4th, then a 3 XP floor after that.
--   2. A 60 XP/day cap on challenge-XP specifically (CHALLENGE_XP_DAILY_CAP,
--      the one literal to change), nested inside award_xp's existing global
--      400 XP/day cap — both are real, so this can't just be farmed up to
--      400 XP/day via challenges alone.
--
-- kind != 'manual' challenges (journal/mood/breathe/win) are NOT completed
-- here — see auto_complete_challenges() in a later migration, which needs no
-- reflection because the real app action IS the evidence.
-- ============================================================================

create or replace function public.complete_challenge(p_challenge_id uuid, p_reflection jsonb)
returns int -- XP actually awarded, after both caps
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_kind text;
  v_completed_at timestamptz;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
  v_count_today int;
  v_base_xp int;
  v_day_awarded int;
  v_room int;
  v_award int;
  v_actual int;
begin
  select user_id, kind, completed_at into v_owner, v_kind, v_completed_at
  from public.challenges where id = p_challenge_id;

  if v_owner is null or v_owner <> auth.uid() then
    raise exception 'Challenge not found.';
  end if;
  if v_kind <> 'manual' then
    raise exception 'This challenge auto-completes — nothing to confirm here.';
  end if;
  if v_completed_at is not null then
    raise exception 'Already completed.';
  end if;
  if p_reflection is null or p_reflection = '{}'::jsonb then
    raise exception 'A reflection answer is required.';
  end if;

  select count(*) into v_count_today
  from public.challenges
  where user_id = auth.uid() and completed_at is not null and completed_at >= v_day_start;

  v_base_xp := case v_count_today
    when 0 then 15
    when 1 then 12
    when 2 then 9
    when 3 then 6
    else 3
  end;

  select coalesce(sum(xp_awarded), 0) into v_day_awarded
  from public.challenges
  where user_id = auth.uid() and completed_at >= v_day_start;

  v_room := greatest(0, 60 - v_day_awarded); -- CHALLENGE_XP_DAILY_CAP = 60
  v_award := least(v_base_xp, v_room);

  if v_award > 0 then
    select public.award_xp(v_award, 'challenge') into v_actual;
  else
    v_actual := 0;
  end if;

  update public.challenges
  set completed_at = now(), reflection = p_reflection, xp_awarded = v_actual
  where id = p_challenge_id;

  return v_actual;
end;
$$;
grant execute on function public.complete_challenge(uuid, jsonb) to authenticated;
