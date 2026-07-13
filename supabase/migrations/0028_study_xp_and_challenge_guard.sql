-- ============================================================================
-- Équilibre — Real Study XP + complete_challenge hardening (Migration 0028)
-- ----------------------------------------------------------------------------
-- 1. Study (Academics) was the one focus area whose real activity — finishing
--    a Pomodoro work round, completing a Deep Focus Lock session, checking
--    off a study goal — never earned XP. Extends award_xp_for_reason (0026)
--    with three new reasons, mirroring lib/actions.ts's XP map exactly, same
--    "server mirrors the client constant" pattern as every other reason here.
--
-- 2. complete_challenge / _complete_challenge_core (0017/0018/0021) never
--    explicitly guarded against auth.uid() being null before using it, unlike
--    every other SECURITY DEFINER function in this schema (award_xp,
--    spend_xp, record_pdf_download, etc. all raise 'Not authenticated.'
--    up front). In practice the two granted entry points already check
--    ownership against auth.uid(), but adding the same explicit guard here
--    matches the established pattern instead of being the one exception to
--    it. Also adds a belt-and-suspenders `user_id = auth.uid()` filter to
--    _complete_challenge_core's final UPDATE — a no-op today since both
--    callers already verify ownership before reaching it, but it means the
--    internal function is safe on its own terms if a future call path is
--    ever added without the same care.
-- ============================================================================

create or replace function public.award_xp_for_reason(p_reason text)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_delta int;
begin
  v_delta := case p_reason
    when 'checkin'         then 10
    when 'mood'             then 5
    when 'breathing'        then 30
    when 'grounding'        then 10
    when 'win'               then 10
    when 'journal'          then 15
    when 'values'            then 15
    when 'letter'            then 25
    when 'community_post'   then 20
    when 'study_pomodoro'    then 15
    when 'study_deep_focus'  then 25
    when 'study_goal'        then 10
    else null
  end;

  if v_delta is null then
    raise exception 'Unknown XP reason: %', p_reason;
  end if;

  return public.award_xp(v_delta, p_reason);
end;
$$;
-- Signature unchanged, so the 0026 grant to `authenticated` still applies.

create or replace function public._complete_challenge_core(p_challenge_id uuid, p_reflection jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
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
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select count(*) into v_count_today
  from public.challenges
  where user_id = v_user and completed_at is not null and completed_at >= v_day_start;

  v_base_xp := case v_count_today
    when 0 then 15 when 1 then 12 when 2 then 9 when 3 then 6 else 3
  end;

  select coalesce(sum(xp_awarded), 0) into v_day_awarded
  from public.challenges
  where user_id = v_user and completed_at >= v_day_start;

  v_room := greatest(0, 60 - v_day_awarded); -- CHALLENGE_XP_DAILY_CAP = 60
  v_award := least(v_base_xp, v_room);

  if v_award > 0 then
    select xp into v_xp_before from public.profiles where id = v_user;
    select public.award_xp(v_award, 'challenge') into v_xp_after;
    v_actual := v_xp_after - v_xp_before; -- award_xp returns the new TOTAL, not the delta
  else
    v_actual := 0;
  end if;

  update public.challenges
  set completed_at = now(), reflection = p_reflection, xp_awarded = v_actual
  where id = p_challenge_id and user_id = v_user;

  return v_actual;
end;
$$;

create or replace function public.complete_challenge(p_challenge_id uuid, p_reflection jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_owner uuid;
  v_kind text;
  v_completed_at timestamptz;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select user_id, kind, completed_at into v_owner, v_kind, v_completed_at
  from public.challenges where id = p_challenge_id;

  if v_owner is null or v_owner <> v_user then raise exception 'Challenge not found.'; end if;
  if v_kind <> 'manual' then raise exception 'This challenge auto-completes — nothing to confirm here.'; end if;
  if v_completed_at is not null then raise exception 'Already completed.'; end if;
  if p_reflection is null or p_reflection = '{}'::jsonb then raise exception 'A reflection answer is required.'; end if;

  return public._complete_challenge_core(p_challenge_id, p_reflection);
end;
$$;
-- Signature unchanged, so the 0018 grant to `authenticated` still applies.
