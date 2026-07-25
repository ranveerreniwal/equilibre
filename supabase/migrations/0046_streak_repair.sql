-- Equilibre migration 0046: streak repair
-- ----------------------------------------------------------------------------
-- Streak FREEZE (migration 0004/0026) prevents a break before it happens, if
-- the user owns a token. REPAIR is a distinct, separate mechanic for after a
-- streak has already reset with no freeze available: a one-time, free, 48-hour
-- recovery window. Free — not Petals-gated like Duolingo's paid gem repair —
-- because this app's reminders are already framed as pressure-free ("no
-- pressure, just here when you're ready"); a monetized "undo my slip" would
-- cut against that tone.
-- ----------------------------------------------------------------------------

alter table public.profiles
  add column if not exists pre_break_streak int,
  add column if not exists streak_broken_at timestamptz;

-- bump_streak(): unchanged gap=1 and freeze paths, except they now also clear
-- any pending repair offer (once a new streak is underway, restoring the old
-- one no longer makes sense). The final fallback branch (real reset) now
-- records what broke and when, but only when there was something to lose
-- (v_streak > 0) — a first-ever check-in is not a "break".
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

-- repair_streak(): restores the streak that broke, once, within 48 hours of
-- the break. The caller must already have today's check-in counted (bump_streak
-- runs first and leaves streak = 1) — repairing adds the restored run back on
-- top of that, so the user doesn't lose credit for today either.
create or replace function public.repair_streak()
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_pre int;
  v_broken_at timestamptz;
  v_current int;
  v_new int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select pre_break_streak, streak_broken_at, streak into v_pre, v_broken_at, v_current
    from public.profiles where id = v_user for update;

  if v_pre is null or v_broken_at is null then
    raise exception 'Nothing to repair.';
  end if;
  if now() - v_broken_at > interval '48 hours' then
    raise exception 'Repair window has passed.';
  end if;

  v_new := v_pre + v_current;
  update public.profiles
    set streak = v_new, pre_break_streak = null, streak_broken_at = null
    where id = v_user;

  return v_new;
end;
$$;

revoke execute on function public.repair_streak() from public;
grant execute on function public.repair_streak() to authenticated;

revoke execute on function public.bump_streak(integer) from public;
grant execute on function public.bump_streak(integer) to authenticated;
