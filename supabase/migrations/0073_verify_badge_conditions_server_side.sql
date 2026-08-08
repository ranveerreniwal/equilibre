-- ============================================================================
-- Équilibre migration 0073: record_badge_earned() never checked the badge
-- condition it was recording.
-- ----------------------------------------------------------------------------
-- Migration 0024 made badge unlocks durable (user_badges, once earned stays
-- earned even if the local stat that triggered it changes later — see
-- lib/badges.ts's isEarned()) but record_badge_earned(p_badge_key) has
-- always just inserted whatever key the client sent, keyed only by
-- ownership (own row) — the exact "bare RPC call, no real cost or proof"
-- shape this whole audit series exists to close, just not one any prior
-- pass looked at (0026/0059/0066/0068 all reviewed XP/Petals-granting
-- functions; this one grants no currency, so it fell outside that lens even
-- though it's the same bug). Live proof of concept, no app interaction:
--
--   POST /rest/v1/rpc/record_badge_earned
--   apikey: <anon key>   Authorization: Bearer <a day-1 user's JWT>
--   {"p_badge_key": "streak365"}
--
-- permanently marks "One year strong" as earned for an account with a
-- 1-day streak — my_earned_badges() will report it forever after, and
-- isEarned() has no path back to false once earnedBadgeKeys contains it.
-- Same call with "legendaryhatcher"/"shinyhunter"/"neonmaker"/"trader"/
-- "centurion"/"collector"/any journal-or-post-count badge fabricates each of
-- those identically.
--
-- Fix: for every badge whose condition is fully computable from real
-- server-owned data (the same fields lib/actions.ts's loadBadgeStats()
-- already returns, i.e. the ones NOT sourced from local-only AsyncStorage
-- trackers), recompute the condition here and reject the call outright if
-- it doesn't hold. About a third of the 26 badges (mood count, wheel spins,
-- grass missions, focus sessions, tobacco/alcohol/vape free-days, verified
-- goals, night owl) have no server row to check at all — 0024's own header
-- already documented and accepted that as a real, deliberate limit ("this
-- migration does NOT make every underlying stat server-verified... a much
-- larger change than 'badges are fake'"), and this migration doesn't change
-- that trade-off or scope-creep into building it. What it does fix is that
-- the badges which ALREADY have a real server-side source of truth get it
-- actually checked, instead of trusting the client for those too.
-- ============================================================================

create or replace function public.record_badge_earned(p_badge_key text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := auth.uid();
  v_xp    int;
  v_streak int;
  v_condition_met boolean;
begin
  if v_user is null then
    raise exception 'Not authenticated.';
  end if;

  select xp, streak into v_xp, v_streak from public.profiles where id = v_user;

  v_condition_met := case p_badge_key
    when 'firstcheckin'   then v_streak >= 1
    when 'streak7'        then v_streak >= 7
    when 'streak30'       then v_streak >= 30
    when 'streak100'      then v_streak >= 100
    when 'streak365'      then v_streak >= 365
    when 'journalkeeper'  then (select count(*) from public.journal_entries where user_id = v_user) >= 5
    when 'reflective'     then (select count(*) from public.journal_entries where user_id = v_user) >= 15
    when 'kindsoul'       then (select count(*) from public.posts where author_id = v_user) >= 1
    when 'supporter'      then (select count(*) from public.posts where author_id = v_user) >= 10
    when 'centurion'      then public.level_for_xp(v_xp) >= 5
    when 'collector'      then v_xp >= 2000  -- petalsEarnedTotal reuses lifetime xp (1:1 award, migration 0008)
    when 'legendaryhatcher' then (select count(*) from public.user_pets where user_id = v_user and rarity = 'legendary') >= 1
    when 'neonmaker'      then (select count(*) from public.user_pets where user_id = v_user and neon_level >= 1) >= 1
    when 'shinyhunter'    then (select count(*) from public.user_pets where user_id = v_user and is_shiny = true) >= 1
    when 'trader'         then (
      select count(*) from public.trade_offers
      where status = 'accepted' and (offer_user_id = v_user or accepted_by_user_id = v_user)
    ) >= 1
    -- Every other key (moodmaster, moodtracker, studystar, grasstoucher,
    -- explorer, wheelspinner, focusfinisher, deepworker, allbalanced,
    -- nightowl, smokefree7, smokefree30, drymonth, firststep, and the
    -- rotating seasonal_* keys) sources from local-only AsyncStorage
    -- trackers with no server table to check against — accepted gap per
    -- 0024's own header, unchanged by this migration. NULL here means
    -- "no server opinion", not "verified false".
    else null
  end;

  if v_condition_met is false then
    raise exception 'Badge condition not met for %.', p_badge_key;
  end if;

  insert into public.user_badges (user_id, badge_key)
  values (v_user, p_badge_key)
  on conflict (user_id, badge_key) do nothing;
end;
$$;

revoke execute on function public.record_badge_earned(text) from public;
grant  execute on function public.record_badge_earned(text) to authenticated;
