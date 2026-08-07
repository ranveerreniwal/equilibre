-- ============================================================================
-- Équilibre migration 0068: close the same class of gap the mood-XP fix
-- (0066) closed, for four more reasons that turned out to have it too.
-- ----------------------------------------------------------------------------
-- Adversarial read-through of every award_xp_for_reason() case (prompted by
-- the user asking for a deliberate abuse audit, not found via UI testing —
-- there's no visual symptom): 'breathing', 'study_pomodoro',
-- 'study_deep_focus', and 'study_goal' all award real XP (10-30 each) with
-- ZERO server-side proof of the underlying activity — no completed row, no
-- elapsed-time check, nothing. lib/actions.ts's completeBreathing() /
-- awardStudyXp() call award_xp_for_reason() directly with no corresponding
-- insert anywhere, unlike journal/wins/community_post (which at least
-- require a real, visible content row first) or checkin/mood (which are
-- now both cooldown-gated). A user hitting these RPCs directly (bypassing
-- the app entirely — same anon key + valid JWT anyone can extract) could
-- claim the shared 400 XP/day cap in seconds with zero real study or
-- breathing activity, entirely invisibly (no trace in any content table).
--
-- study_pomodoro/study_deep_focus/study_goal have no server row to check
-- against at all (Study's goals and timers are local-only — see actions.ts's
-- own comment on save_goal_reflection), so a real "did this really happen"
-- check isn't possible without a much bigger schema change. A cooldown
-- calibrated to the fastest realistic legitimate completion is the same
-- proportionate trade-off already applied to mood: doesn't block real use,
-- closes the instant-loop case.
--
-- Cooldown windows, each conservative relative to real minimum session
-- length (app/tabs/study.tsx): Pomodoro defaults to 25 min work rounds
-- (10 min cooldown leaves headroom for a fast custom round); Deep Focus
-- Lock's shortest preset is 30 min (15 min cooldown); a 4-7-8 breathing
-- exercise takes a couple of minutes and people realistically do it several
-- times a day (3 min); study goals can legitimately be marked done back to
-- back after a session ends (3 min, looser than the timers).
-- ============================================================================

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
  v_cooldown interval;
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

  v_cooldown := case p_reason
    when 'mood'            then interval '2 hours'
    when 'breathing'       then interval '3 minutes'
    when 'study_goal'      then interval '3 minutes'
    when 'study_pomodoro'  then interval '10 minutes'
    when 'study_deep_focus' then interval '15 minutes'
    else null
  end;

  if v_cooldown is not null then
    select exists (
      select 1 from public.xp_ledger
      where user_id = v_user and reason = p_reason and created_at >= now() - v_cooldown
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
grant  execute on function public.award_xp_for_reason(text) to authenticated;
