-- ============================================================================
-- Équilibre migration 0065: fix a stale "Restore my streak" offer surviving
-- a brand-new streak.
-- ----------------------------------------------------------------------------
-- bump_streak() (0046) clears pre_break_streak/streak_broken_at in its
-- continuing-streak branch (gap=1) and its freeze branch, but NOT in the
-- very-first-check-in-ever branch (last_streak_day is null) — an oversight.
-- Any account whose streak/last_streak_day got reset to zero/null while an
-- old break's repair offer was still inside its 48-hour window would see
-- "Restore my streak" reappear for a streak that has nothing to do with the
-- one actually being offered, and repair_streak() would then add that old
-- number on top of a fresh, unrelated streak. Found via live testing on a
-- test account carrying exactly that leftover state — not a hypothetical.
-- Only the null-last-streak-day branch changes; every other branch and the
-- repair_streak() function itself are already correct.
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
