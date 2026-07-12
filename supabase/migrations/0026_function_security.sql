-- ============================================================================
-- Équilibre — Function Security Hardening (Migration 0026)
-- ----------------------------------------------------------------------------
-- No prior migration ever issued a REVOKE or altered default privileges, so
-- every function in this schema has carried Postgres's default
-- EXECUTE ... TO PUBLIC since the day it was created — anon and authenticated
-- both inherit that. Most functions were only safe because their own body
-- checks auth.uid(), not because of any actual privilege restriction.
--
-- Live-tested against the real project before writing this (see the Phase 1
-- triage report): a fresh authenticated user could call award_xp(5000,
-- 'anything') directly and receive real XP/Petals; purchase_item_petals
-- trusted the caller's own price with no server-side catalog; bump_streak
-- could be called with zero real check-in ever written.
--
-- This migration:
--   1. Adds two new wrapper functions that remove client control over the
--      values that mattered (XP amount, item price) instead of just
--      re-hiding the same trust in a new name.
--   2. Adds a real-check-in guard inside bump_streak itself.
--   3. Locks every function down to the narrowest role that actually needs
--      it — REVOKE EXECUTE ... FROM PUBLIC first (the only way to actually
--      remove anon's inherited access — revoking from "anon" alone does NOT
--      work while a PUBLIC grant still stands), then re-GRANT to
--      authenticated only where the app genuinely calls it as a logged-in
--      user (bucket B). Bucket C functions get no re-grant at all — they
--      remain callable only from inside other SECURITY DEFINER functions,
--      which execute as their owner, not through the caller's role.
--   4. Pins search_path on the 5 functions the linter flagged for it.
--
-- No feature changes: every legitimate action produces the exact same XP,
-- Petal cost, and streak behavior as before. Only the client's ability to
-- dictate those numbers directly is removed.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1a. award_xp_for_reason(reason) — the only XP-granting entry point simple
-- actions (checkin, mood, breathing, grounding, win, journal, values, letter,
-- community_post) are allowed to call directly. No p_delta parameter at all:
-- the amount is looked up here, mirroring lib/actions.ts's XP map exactly,
-- the same "server mirrors the client constant" pattern already used for the
-- level curve (migration 0014). complete_challenge/claim_reflection_streak
-- etc. keep calling award_xp() directly — they already validate real
-- activity before doing so; this wrapper is for the actions that didn't.
-- ----------------------------------------------------------------------------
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
    else null
  end;

  if v_delta is null then
    raise exception 'Unknown XP reason: %', p_reason;
  end if;

  return public.award_xp(v_delta, p_reason);
end;
$$;

-- ----------------------------------------------------------------------------
-- 1b. purchase_item_petals_catalog(item_key) — the only purchase entry point
-- the client is allowed to call. No p_cost parameter: the real price is
-- looked up here, mirroring lib/rewards.ts's REWARDS array, lib/pet.ts's
-- ACCESSORIES array, and app/tabs/pet.tsx's STREAK_FREEZE_COST exactly.
-- ----------------------------------------------------------------------------
create or replace function public.purchase_item_petals_catalog(p_item_key text)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cost int;
begin
  v_cost := case p_item_key
    -- lib/rewards.ts REWARDS
    when 'motivation_pack'   then 250
    when 'theme_sunset'      then 500
    when 'mood_icons_custom' then 450
    when 'avatar_fox'        then 800
    when 'avatar_owl'        then 800
    when 'theme_midnight'    then 900
    when 'gold_frame'        then 1200
    -- lib/pet.ts ACCESSORIES
    when 'pet_bow'           then 30
    when 'pet_glasses'       then 40
    when 'pet_hat'           then 50
    when 'pet_crown'         then 100
    -- app/tabs/pet.tsx STREAK_FREEZE_COST
    when 'streak_freeze'     then 300
    else null
  end;

  if v_cost is null then
    raise exception 'Unknown item: %', p_item_key;
  end if;

  return public.purchase_item_petals(p_item_key, v_cost);
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. bump_streak: require a real check-in to exist for today before bumping.
-- Same day-boundary logic as before (migration 0005) — this only adds the
-- guard at the top. A checkin "counts" the same way Home already treats it
-- (app/tabs/index.tsx's loadCheckinStatus: a row with goal is not null,
-- created today).
-- ----------------------------------------------------------------------------
create or replace function public.bump_streak()
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_last date;
  v_today date := (now() at time zone 'utc')::date;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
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

-- ----------------------------------------------------------------------------
-- 3. Grants. REVOKE FROM PUBLIC first everywhere — revoking from "anon"
-- alone would do nothing while the original PUBLIC grant still stands.
-- ----------------------------------------------------------------------------

-- Bucket B — authenticated only (the app calls these directly as a logged-in
-- user; none are needed before a session exists).
revoke execute on function public.redeem_guardian_code(text) from public;
grant  execute on function public.redeem_guardian_code(text) to authenticated;

revoke execute on function public.is_sharing_guardian(uuid, text) from public;
grant  execute on function public.is_sharing_guardian(uuid, text) to authenticated;

revoke execute on function public.is_banned() from public;
grant  execute on function public.is_banned() to authenticated;

revoke execute on function public.guardian_visible_children() from public;
grant  execute on function public.guardian_visible_children() to authenticated;

revoke execute on function public.child_visible_guardian() from public;
grant  execute on function public.child_visible_guardian() to authenticated;

revoke execute on function public.community_alias_for(uuid[]) from public;
grant  execute on function public.community_alias_for(uuid[]) to authenticated;

revoke execute on function public.post_like_counts(uuid[]) from public;
grant  execute on function public.post_like_counts(uuid[]) to authenticated;

revoke execute on function public.my_letters() from public;
grant  execute on function public.my_letters() to authenticated;

revoke execute on function public.letters_sealed_count() from public;
grant  execute on function public.letters_sealed_count() to authenticated;

revoke execute on function public.add_manual_challenge(text) from public;
grant  execute on function public.add_manual_challenge(text) to authenticated;

revoke execute on function public.generate_challenges(text[]) from public;
grant  execute on function public.generate_challenges(text[]) to authenticated;

revoke execute on function public.challenge_generations_remaining_today() from public;
grant  execute on function public.challenge_generations_remaining_today() to authenticated;

revoke execute on function public.complete_challenge(uuid, jsonb) from public;
grant  execute on function public.complete_challenge(uuid, jsonb) to authenticated;

revoke execute on function public.auto_complete_challenges(text) from public;
grant  execute on function public.auto_complete_challenges(text) to authenticated;

revoke execute on function public.ensure_daily_observable_challenge() from public;
grant  execute on function public.ensure_daily_observable_challenge() to authenticated;

revoke execute on function public.my_earned_badges() from public;
grant  execute on function public.my_earned_badges() to authenticated;

revoke execute on function public.record_badge_earned(text) from public;
grant  execute on function public.record_badge_earned(text) to authenticated;

revoke execute on function public.claim_reflection_streak() from public;
grant  execute on function public.claim_reflection_streak() to authenticated;

revoke execute on function public.bump_streak() from public;
grant  execute on function public.bump_streak() to authenticated;

-- The two new safe wrappers — authenticated only.
revoke execute on function public.award_xp_for_reason(text) from public;
grant  execute on function public.award_xp_for_reason(text) to authenticated;

revoke execute on function public.purchase_item_petals_catalog(text) from public;
grant  execute on function public.purchase_item_petals_catalog(text) to authenticated;

-- Bucket C — internal only. No re-grant to anyone: only reachable from
-- inside another SECURITY DEFINER function, which runs as its owner, not
-- through the original caller's role.
revoke execute on function public.level_for_xp(int) from public;
revoke execute on function public.is_genuine_challenge_text(text) from public;
revoke execute on function public.consume_streak_freeze() from public;
revoke execute on function public._complete_challenge_core(uuid, jsonb) from public;
revoke execute on function public.spend_xp(int, text) from public;
revoke execute on function public.purchase_item(text, int) from public;
revoke execute on function public.spend_petals(int, text) from public;
revoke execute on function public.award_xp(int, text) from public;
revoke execute on function public.purchase_item_petals(text, int) from public;

-- ----------------------------------------------------------------------------
-- 4. Pin search_path on the 5 functions the linter flagged. Using
-- `SET search_path = public, pg_temp` to match the style already used inline
-- in every other function in this schema (not the empty-string +
-- fully-qualified-names style — this codebase has never used that pattern,
-- and mixing styles would be its own source of confusion).
-- ----------------------------------------------------------------------------
alter function public.touch_updated_at() set search_path = public, pg_temp;
alter function public.protect_guardian_link_columns() set search_path = public, pg_temp;
alter function public.protect_server_columns() set search_path = public, pg_temp;
alter function public.level_for_xp(int) set search_path = public, pg_temp;
alter function public.is_genuine_challenge_text(text) set search_path = public, pg_temp;
