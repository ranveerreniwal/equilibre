-- Equilibre migration 0044: streak timezone fix
-- bump_streak() decided "today" using UTC while the client decides "today"
-- using local device time. Around midnight for non-UTC-zero users, these
-- disagreed. This version takes the client's own timezone offset and
-- computes day boundaries against that instead.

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

drop function if exists public.bump_streak();

revoke execute on function public.bump_streak(integer) from public;
grant execute on function public.bump_streak(integer) to authenticated;

select proname, pg_get_function_identity_arguments(oid) as args from pg_proc where pronamespace = 'public'::regnamespace and proname = 'bump_streak';
