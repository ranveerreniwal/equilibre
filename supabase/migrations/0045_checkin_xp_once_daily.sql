-- Equilibre migration 0045: cap check-in XP to once per UTC day
-- saveCheckin() inserts into checkins unconditionally and always calls
-- award_xp_for_reason('checkin') — Home's own check-in button disables
-- itself once already checked in today, but that's a client-side-only
-- guard. Reaching /checkin a second time the same day (back-navigation,
-- a direct deep link) still awarded a second full 10 XP with nothing
-- stopping it server-side. bump_streak() was already safe from a related
-- issue (it no-ops on a same-day repeat), XP itself was not.
--
-- UTC-day boundary, matching this same file's sibling functions' existing
-- style (see 0008's daily Petals cap) — this is a coarse "don't reward an
-- obvious repeat" guard, not a user-facing date display, so it doesn't need
-- the client-timezone-awareness bump_streak has (migration 0044).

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
  v_already_today boolean;
  v_current_xp int;
begin
  -- Full case list as of 0028 (the latest prior redefinition) — carrying
  -- forward study_pomodoro/study_deep_focus/study_goal, which 0026's
  -- original version didn't have yet.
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
    ) into v_already_today;

    if v_already_today then
      select xp into v_current_xp from public.profiles where id = v_user;
      return v_current_xp;
    end if;
  end if;

  return public.award_xp(v_delta, p_reason);
end;
$$;
