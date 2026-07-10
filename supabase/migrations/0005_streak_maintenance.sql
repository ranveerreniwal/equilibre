-- ============================================================================
-- Équilibre — Streak Maintenance (Migration 0005)
-- ----------------------------------------------------------------------------
-- Keeps the streak count server-authoritative, same principle as XP. Called
-- after a check-in. Logic:
--   * If the user already checked in today, streak is unchanged.
--   * If their last activity was yesterday, streak increments.
--   * If they missed one or more days, try to consume a streak-freeze token to
--     preserve the streak; otherwise the streak resets to 1 (today counts).
--
-- We track the last streak day on the profile to compare against.
-- ============================================================================

alter table public.profiles
  add column if not exists last_streak_day date;

create or replace function public.bump_streak()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_last date;
  v_today date := (now() at time zone 'utc')::date;
  v_streak int;
  v_gap int;
  v_froze boolean;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select last_streak_day, streak into v_last, v_streak
    from public.profiles where id = v_user for update;

  if v_last is null then
    -- First ever streak day.
    update public.profiles set streak = 1, last_streak_day = v_today where id = v_user;
    return 1;
  end if;

  if v_last = v_today then
    -- Already counted today.
    return v_streak;
  end if;

  v_gap := v_today - v_last;

  if v_gap = 1 then
    -- Consecutive day.
    update public.profiles
      set streak = v_streak + 1, last_streak_day = v_today
      where id = v_user
      returning streak into v_streak;
    return v_streak;
  end if;

  -- Missed one or more days (gap >= 2). Try to consume a freeze token.
  v_froze := public.consume_streak_freeze();
  if v_froze then
    -- Preserve streak, advance the marker so we don't double-charge.
    update public.profiles
      set streak = v_streak + 1, last_streak_day = v_today
      where id = v_user
      returning streak into v_streak;
    return v_streak;
  end if;

  -- No token: reset. Today counts as day 1.
  update public.profiles set streak = 1, last_streak_day = v_today where id = v_user;
  return 1;
end;
$$;
