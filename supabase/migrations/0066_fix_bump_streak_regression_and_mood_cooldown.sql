-- ============================================================================
-- Équilibre migration 0066: fix a regression from 0065, and close a mood-XP
-- grinding exploit.
-- ----------------------------------------------------------------------------
-- Part 1 — 0065 regression fix:
-- 0065 re-declared bump_streak() to fix a stale streak-repair offer, but its
-- body was copied from 0046's original version, not 0059's later one — which
-- had added a p_tz_offset_min clamp (H-08: an unclamped, entirely
-- client-supplied offset could shift which calendar day "today" is and mask
-- a real streak gap). That clamp was silently dropped by 0065. This
-- re-declaration merges both fixes: 0059's v_clamped_offset AND 0065's
-- pre_break_streak/streak_broken_at clearing in the first-ever-checkin
-- branch. Nothing else changes from either version.
--
-- Part 2 — mood-XP cooldown:
-- logMood() (lib/actions.ts) has no cap at all — every call inserts a
-- checkins row and awards XP unconditionally, so it could be spammed for
-- unlimited XP/Petals. award_xp_for_reason() already has a precedent for
-- exactly this shape (the 'checkin' branch, capped once per UTC day, from
-- 0045) — mood gets the same treatment, capped once per rolling 2 hours
-- instead of once per calendar day, since mood is meant to be logged
-- multiple times through a day, just not spammed. The checkins row itself
-- still always gets inserted (mood history has value on its own) — only the
-- XP award is capped, same as checkin's existing pattern.
-- ============================================================================

create or replace function public.bump_streak(p_tz_offset_min integer default 0)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_clamped_offset int := greatest(-720, least(720, p_tz_offset_min));
  v_local_now timestamptz := now() - (v_clamped_offset * interval '1 minute');
  v_today date := v_local_now::date;
  v_day_start timestamptz := date_trunc('day', v_local_now) + (v_clamped_offset * interval '1 minute');
  v_last date;
  v_streak int;
  v_gap int;
  v_froze boolean;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  if not exists (
    select 1 from public.checkins
    where user_id = v_user and goal is not null and created_at >= v_day_start
  ) then
    raise exception 'No check-in found for today.';
  end if;

  select last_streak_day, streak into v_last, v_streak
    from public.profiles where id = v_user for update;

  if v_last is null then
    update public.profiles
      set streak = 1, last_streak_day = v_today,
          pre_break_streak = null, streak_broken_at = null
      where id = v_user;
    return 1;
  end if;

  if v_last = v_today then
    return v_streak;
  end if;

  v_gap := v_today - v_last;

  if v_gap = 1 then
    update public.profiles
      set streak = v_streak + 1, last_streak_day = v_today,
          pre_break_streak = null, streak_broken_at = null
      where id = v_user
      returning streak into v_streak;
    return v_streak;
  end if;

  v_froze := public.consume_streak_freeze();
  if v_froze then
    update public.profiles
      set streak = v_streak + 1, last_streak_day = v_today,
          pre_break_streak = null, streak_broken_at = null
      where id = v_user
      returning streak into v_streak;
    return v_streak;
  end if;

  update public.profiles
    set streak = 1, last_streak_day = v_today,
        pre_break_streak = case when v_streak > 0 then v_streak else pre_break_streak end,
        streak_broken_at = case when v_streak > 0 then now() else streak_broken_at end
    where id = v_user;
  return 1;
end;
$$;

revoke execute on function public.bump_streak(integer) from public;
grant execute on function public.bump_streak(integer) to authenticated;

create or replace function public.award_xp_for_reason(p_reason text)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_delta int;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
  v_already_capped boolean;
  v_current_xp int;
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

  if p_reason = 'checkin' then
    select exists (
      select 1 from public.xp_ledger
      where user_id = v_user and reason = 'checkin' and created_at >= v_day_start
    ) into v_already_capped;

    if v_already_capped then
      select xp into v_current_xp from public.profiles where id = v_user;
      return v_current_xp;
    end if;
  end if;

  -- Rolling 2-hour window, not a calendar-day cap — mood is meant to be
  -- logged more than once a day, just not spammed for XP.
  if p_reason = 'mood' then
    select exists (
      select 1 from public.xp_ledger
      where user_id = v_user and reason = 'mood' and created_at >= now() - interval '2 hours'
    ) into v_already_capped;

    if v_already_capped then
      select xp into v_current_xp from public.profiles where id = v_user;
      return v_current_xp;
    end if;
  end if;

  return public.award_xp(v_delta, p_reason);
end;
$$;

revoke execute on function public.award_xp_for_reason(text) from public, anon;
grant execute on function public.award_xp_for_reason(text) to authenticated;
