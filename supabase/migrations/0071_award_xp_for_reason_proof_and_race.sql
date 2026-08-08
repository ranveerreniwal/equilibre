-- ============================================================================
-- Équilibre migration 0071: close two gaps in award_xp_for_reason() found in
-- this session's "redo the XP glitch scan, deep this time" adversarial pass.
-- ----------------------------------------------------------------------------
-- Both parts touch the same function, so — same precedent as 0066 bundling
-- an unrelated regression fix with the mood-cooldown fix — they're shipped
-- together rather than as two migrations that would each rewrite the whole
-- function body over the other's changes.
--
-- PART 1 — six reasons award real XP for a bare RPC call with ZERO proof.
-- 0066/0068 closed this exact "award something for a bare RPC call, no real
-- cost or proof" shape for mood/breathing/study_pomodoro/study_deep_focus/
-- study_goal, but their own case-by-case review stopped there. Re-reading
-- every remaining branch of award_xp_for_reason(): 'checkin', 'grounding',
-- 'win', 'journal', 'values', 'letter', and 'community_post' all award XP
-- purely from the reason string, with NO check that the matching real content
-- row (checkins/journal_entries/wins/values_statements/future_letters/posts)
-- was ever written. lib/actions.ts's screens always insert the real row
-- first and award second, but that ordering is a CLIENT convention, not a
-- server rule — 0068's own header even says journal/wins/community_post
-- "at least require a real, visible content row first," which is true of the
-- app's UI but false of the RPC itself. Proof of concept, zero app
-- interaction required, repeatable up to the existing 400 XP/day cap:
--
--   POST /rest/v1/rpc/award_xp_for_reason
--   apikey: <anon key>   Authorization: Bearer <any real user's JWT>
--   {"p_reason": "letter"}          -> +25 XP/Petals, no future_letters row
--   {"p_reason": "journal"}         -> +15 XP/Petals, no journal_entries row
--   {"p_reason": "community_post"}  -> +20 XP/Petals, no posts row
--   {"p_reason": "win"}             -> +10 XP/Petals, no wins row
--   {"p_reason": "values"}          -> +15 XP/Petals, no values_statements row
--   {"p_reason": "checkin"}         -> +10 XP/Petals/day forever, no checkins row
--
-- Fix: a lifetime "real content ever created" counter per user
-- (content_creation_counts, maintained by AFTER INSERT triggers — INSERT
-- only, never decremented, so it can't be deflated by deleting a post
-- (deletePost exists) or letting a journal entry auto-burn (migration 0056)
-- after it already paid out). award_xp_for_reason now refuses to pay out
-- reason R again once the number of past successful R awards already equals
-- the number of real rows ever created for R's content type — i.e. every
-- award must be backed by its own distinct real row, past or present.
-- 'checkin' vs 'mood' are distinguished by checkins.goal (matches
-- bump_streak's own definition of a real check-in, migration 0059);
-- 'grounding' and 'journal' share journal_entries (both write there and
-- nothing on the row distinguishes them) so they draw from one shared
-- counter and one shared awarded-count — still requires one real row per
-- combined award, just not attributable to a specific one of the two.
-- 'breathing'/'study_pomodoro'/'study_deep_focus'/'study_goal' are
-- deliberately left alone: 0068 already established there is no server row
-- for these (Study's timers/goals are local-only) and building one is a
-- much bigger change than this pass is scoped for — their existing
-- cooldowns are the accepted, proportionate mitigation, unchanged here.
--
-- PART 2 — the cooldown/cap checks race under concurrency.
-- Every existing guard (checkin's once-a-day check, mood's 2h cooldown, the
-- study/breathing cooldowns from 0068, and this migration's new real-content
-- counts) is a plain SELECT before the eventual INSERT — none of it holds a
-- lock. award_xp() itself takes `for update` on the profiles row (0049 H5),
-- but only AFTER these checks already passed, and only to protect the global
-- 400/day cap, not any individual reason's own guard. Two (or twenty)
-- concurrent calls to the same RPC land their SELECTs before any of them has
-- committed its INSERT, so all of them see "not yet awarded" and all of them
-- get paid — e.g. firing 20 concurrent {"p_reason":"breathing"} calls
-- (Promise.all against the raw REST endpoint, bypassing the app's own
-- one-call-at-a-time UI entirely) nets ~20x the 3-minute cooldown's intended
-- payout in one burst, and the same shape applies to every other guard added
-- here or in 0066/0068. Fix: a single pg_advisory_xact_lock keyed on
-- (user, reason-group) at the very top of the function, same tool 0059's
-- M-09 already used for enforce_content_rate_limit()'s identical
-- read-then-insert race — it serializes concurrent calls for the same
-- user+reason so the second call's checks run against the first call's
-- already-committed state instead of stale pre-award state.
-- ============================================================================

create table if not exists public.content_creation_counts (
  user_id       uuid primary key references public.profiles(id) on delete cascade,
  checkins_ever int not null default 0,  -- checkins rows with goal is not null
  moodlogs_ever int not null default 0,  -- checkins rows with goal is null
  journal_ever  int not null default 0,
  wins_ever     int not null default 0,
  posts_ever    int not null default 0,
  letters_ever  int not null default 0
);
alter table public.content_creation_counts enable row level security;
-- No client-facing policies at all: only the triggers below (running as the
-- table owner, same as every other rate-limit/counter table in this schema)
-- and award_xp_for_reason() (SECURITY DEFINER) ever touch this table.

create or replace function public.bump_content_creation_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid;
begin
  if TG_TABLE_NAME = 'checkins' then
    v_owner := new.user_id;
    if new.goal is not null then
      insert into public.content_creation_counts (user_id, checkins_ever) values (v_owner, 1)
        on conflict (user_id) do update
          set checkins_ever = public.content_creation_counts.checkins_ever + 1;
    else
      insert into public.content_creation_counts (user_id, moodlogs_ever) values (v_owner, 1)
        on conflict (user_id) do update
          set moodlogs_ever = public.content_creation_counts.moodlogs_ever + 1;
    end if;
  elsif TG_TABLE_NAME = 'journal_entries' then
    v_owner := new.user_id;
    insert into public.content_creation_counts (user_id, journal_ever) values (v_owner, 1)
      on conflict (user_id) do update
        set journal_ever = public.content_creation_counts.journal_ever + 1;
  elsif TG_TABLE_NAME = 'wins' then
    v_owner := new.user_id;
    insert into public.content_creation_counts (user_id, wins_ever) values (v_owner, 1)
      on conflict (user_id) do update
        set wins_ever = public.content_creation_counts.wins_ever + 1;
  elsif TG_TABLE_NAME = 'posts' then
    v_owner := new.author_id;
    insert into public.content_creation_counts (user_id, posts_ever) values (v_owner, 1)
      on conflict (user_id) do update
        set posts_ever = public.content_creation_counts.posts_ever + 1;
  elsif TG_TABLE_NAME = 'future_letters' then
    v_owner := new.user_id;
    insert into public.content_creation_counts (user_id, letters_ever) values (v_owner, 1)
      on conflict (user_id) do update
        set letters_ever = public.content_creation_counts.letters_ever + 1;
  else
    raise exception 'bump_content_creation_count: unrecognized table %', TG_TABLE_NAME;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bump_checkins_count on public.checkins;
create trigger trg_bump_checkins_count
  after insert on public.checkins
  for each row execute function public.bump_content_creation_count();

drop trigger if exists trg_bump_journal_count on public.journal_entries;
create trigger trg_bump_journal_count
  after insert on public.journal_entries
  for each row execute function public.bump_content_creation_count();

drop trigger if exists trg_bump_wins_count on public.wins;
create trigger trg_bump_wins_count
  after insert on public.wins
  for each row execute function public.bump_content_creation_count();

drop trigger if exists trg_bump_posts_count on public.posts;
create trigger trg_bump_posts_count
  after insert on public.posts
  for each row execute function public.bump_content_creation_count();

drop trigger if exists trg_bump_letters_count on public.future_letters;
create trigger trg_bump_letters_count
  after insert on public.future_letters
  for each row execute function public.bump_content_creation_count();

-- ----------------------------------------------------------------------------
-- award_xp_for_reason: adds the advisory lock (Part 2) and the real-content
-- checks (Part 1) on top of 0068's version, unchanged otherwise — same
-- delta map, same checkin/mood/breathing/study_* cooldowns.
-- ----------------------------------------------------------------------------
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
  v_lock_key text;
  v_awarded_count int;
  v_real_count int;
  v_counts public.content_creation_counts;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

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

  -- Part 2: serialize every concurrent call for this user+reason (folding
  -- journal/grounding into one key since they share one counter and one
  -- awarded-count below) so the checks below can't race each other.
  v_lock_key := case when p_reason in ('journal', 'grounding') then 'journal_group' else p_reason end;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || v_lock_key, 0));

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

  v_cooldown := case p_reason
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

  -- Part 1: for the reasons that DO have a real, non-fabricatable server
  -- row backing them, require one such row (ever, lifetime) per past-or-
  -- pending award. 'values' has no counter (it's a single upsert row, not
  -- an append-only table) so its own existence check stands in for a count.
  if p_reason in ('checkin', 'mood', 'grounding', 'journal', 'win', 'community_post', 'letter') then
    select * into v_counts from public.content_creation_counts where user_id = v_user;

    v_real_count := case p_reason
      when 'checkin'                then coalesce(v_counts.checkins_ever, 0)
      when 'mood'                   then coalesce(v_counts.moodlogs_ever, 0)
      when 'grounding', 'journal'   then coalesce(v_counts.journal_ever, 0)
      when 'win'                    then coalesce(v_counts.wins_ever, 0)
      when 'community_post'         then coalesce(v_counts.posts_ever, 0)
      when 'letter'                 then coalesce(v_counts.letters_ever, 0)
    end;

    select count(*) into v_awarded_count
      from public.xp_ledger
      where user_id = v_user
        and reason = any(case when p_reason in ('journal', 'grounding')
                          then array['journal', 'grounding']
                          else array[p_reason] end);

    if v_awarded_count >= v_real_count then
      select xp into v_current_xp from public.profiles where id = v_user;
      return v_current_xp;
    end if;
  elsif p_reason = 'values' then
    select count(*) into v_awarded_count
      from public.xp_ledger where user_id = v_user and reason = 'values';

    if v_awarded_count >= (select count(*) from public.values_statements where user_id = v_user) then
      select xp into v_current_xp from public.profiles where id = v_user;
      return v_current_xp;
    end if;
  end if;

  return public.award_xp(v_delta, p_reason);
end;
$$;

revoke execute on function public.award_xp_for_reason(text) from public, anon;
grant  execute on function public.award_xp_for_reason(text) to authenticated;
