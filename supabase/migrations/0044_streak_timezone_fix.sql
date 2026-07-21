-- ============================================================================
-- Équilibre — Streak Timezone Fix (Migration 0044)
-- ----------------------------------------------------------------------------
-- bump_streak() decided what day it was using UTC (`now() at time zone 'utc'`)
-- while the client decides "today" using local device time (app/tabs/index.tsx,
-- lib/useProfile.ts both use local midnight). For anyone not at UTC+0, there's
-- a window around midnight where the two disagree: a check-in can silently
-- no-op because the server still thinks it's the same UTC day as
-- last_streak_day, or the next check-in sees an inflated gap and burns a
-- streak freeze (or resets to 1) that shouldn't have been needed.
--
-- Same fix app/api/weekly-reflection+api.ts already uses: take the client's
-- own UTC offset (JS's Date#getTimezoneOffset() convention — UTC = local +
-- offset) and compute day boundaries against THAT instead of the server's
-- own timezone, so "today" means the same calendar day the check-in UI
-- itself is showing.
-- ============================================================================

create or replace function public.bump_streak(p_tz_offset_min integer default 0)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_local_now timestamptz := now() - (p_tz_offset_min * interval '1 minute');
  v_today date := v_local_now::date;
  v_day_start timestamptz := date_trunc('day', v_local_now) + (p_tz_offset_min * interval '1 minute');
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
    update public.profiles set streak = 1, last_streak_day = v_today where id = v_user;
    return 1;
  end if;

  if v_last = v_today then
    return v_streak;
  end if;

  v_gap := v_today - v_last;

  if v_gap = 1 then
    update public.profiles
      set streak = v_streak + 1, last_streak_day = v_today
      where id = v_user
      returning streak into v_streak;
    return v_streak;
  end if;

  v_froze := public.consume_streak_freeze();
  if v_froze then
    update public.profiles
      set streak = v_streak + 1, last_streak_day = v_today
      where id = v_user
      returning streak into v_streak;
    return v_streak;
  end if;

  update public.profiles set streak = 1, last_streak_day = v_today where id = v_user;
  return 1;
end;
$$;

-- New signature (int) needs its own grant — the old bump_streak() with no
-- args still exists as a separate overload otherwise, reachable with
-- default 0 (UTC), so drop it explicitly rather than leave two versions.
drop function if exists public.bump_streak();

revoke execute on function public.bump_streak(integer) from public;
grant  execute on function public.bump_streak(integer) to authenticated;
