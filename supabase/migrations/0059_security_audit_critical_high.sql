-- ============================================================================
-- Equilibre migration 0059: fixes for the July 31, 2026 security audit
-- (REPORT.pdf) — the 2 Critical regressions plus the High-severity findings
-- that are DB-side. Both Criticals verified against actual current
-- migration content before writing this fix (this codebase has had at
-- least one prior audit finding turn out to be a misreading — see 0049's
-- own header comment on its "C1" — so nothing here was applied blind).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- URGENT, found while verifying this report (not itself a report finding):
-- profiles_focus_areas_valid (migration 0049) only allow-lists
-- ['tobacco','alcohol','mind','study','screen'] — it predates this session's
-- addition of Vaping as a 6th focus area (lib/focusAreas.ts), so right now
-- any user selecting Vaping in onboarding or Settings gets a live CHECK
-- constraint violation on save. NOT VALID means it was never validated
-- against existing rows anyway (this report's own M-13), so it's safe to
-- just replace outright rather than alter in place.
-- ----------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_focus_areas_valid;
alter table public.profiles
  add constraint profiles_focus_areas_valid
  check (
    focus_areas is null
    or (
      array_length(focus_areas, 1) <= 6
      and focus_areas <@ array['tobacco','alcohol','vaping','mind','study','screen']::text[]
    )
  )
  not valid;

-- ----------------------------------------------------------------------------
-- C-01: award_xp(int, text) was correctly classified "Bucket C" (internal
-- only) in migration 0026 and revoked from PUBLIC with no re-grant — the
-- only client-facing XP entry point is award_xp_for_reason(reason), which
-- determines the delta server-side from a fixed case map. Migration 0049's
-- batch of anon-access corrections accidentally re-granted award_xp itself
-- to authenticated, which lets a client call
-- supabase.rpc('award_xp', { p_delta: 400, p_reason: 'x' }) directly and
-- farm up to the daily cap for free, every day, with zero real activity.
-- ----------------------------------------------------------------------------
-- Live-verified via pg_proc.proacl (queried directly in the SQL Editor,
-- not assumed from migration file history): the live database had an
-- EXPLICIT `anon=X` grant on BOTH award_xp(int,text) AND
-- award_xp_for_reason(text) — not inherited from PUBLIC, and not something
-- any migration file in this repo ever issued. Likely origin: Supabase
-- Studio's dashboard function editor, which has historically defaulted to
-- checking "anon" when a function is created/edited through that UI rather
-- than raw SQL — that action leaves no trace in migration history at all.
-- `revoke ... from authenticated` and later `revoke all ... from public,
-- anon, authenticated` both left this specific anon grant untouched until
-- it was targeted explicitly, which is why this repeats the anon revoke
-- for both functions by name rather than relying on `all`/`public` again.
revoke execute on function public.award_xp(int, text) from public, anon, authenticated;
revoke execute on function public.award_xp_for_reason(text) from anon;
-- award_xp_for_reason() (still authenticated-only, as designed), the
-- complete_challenge()/claim_reflection_streak() family, and this
-- migration's own additions all still work unaffected — they call
-- award_xp() as another SECURITY DEFINER function, which runs as its owner
-- regardless of the caller's own grants.

-- ----------------------------------------------------------------------------
-- C-02: migration 0012 deliberately dropped letters_owner_read because RLS
-- only gates rows, not columns — a direct `select body from future_letters`
-- would return the full sealed body, bypassing the 30-day unlock entirely.
-- my_letters() (SECURITY DEFINER) is the one safe read path: it masks body
-- to null until unlock_at. Migration 0043's blanket "wrap auth.uid() in
-- (select auth.uid()) for performance" sweep re-created this policy along
-- with several genuinely-correct ones, missing that this particular table
-- was never supposed to have one. No client code depends on a raw SELECT
-- here (grepped: every reference is a comment noting there's deliberately
-- no SELECT policy) — only my_letters() and letters_owner_delete (deletion
-- isn't a confidentiality bypass) should remain.
-- ----------------------------------------------------------------------------
drop policy if exists letters_owner_read on public.future_letters;

-- ----------------------------------------------------------------------------
-- H-08: bump_streak()'s p_tz_offset_min is entirely client-supplied with no
-- clamping — weekly-reflection+api.ts already clamps to [-720, 720] but
-- bump_streak itself doesn't, so a scripted client can pass an extreme
-- offset to shift which calendar day "today" is and mask a real streak gap.
--
-- Re-declared from migration 0046's real, current version byte-for-byte,
-- with the ONE change being p_tz_offset_min clamped at the top before use —
-- everything else (the streak-freeze consumption branch, the exact
-- v_day_start formula, the pre_break_streak/streak_broken_at handling) is
-- unchanged. This function was NOT reconstructed from memory: 0046 was read
-- in full first specifically to avoid silently dropping the streak-freeze
-- feature or introducing a v_day_start timezone bug, both of which an
-- earlier draft of this migration did before being caught in review.
-- ----------------------------------------------------------------------------
create or replace function public.bump_streak(p_tz_offset_min integer default 0)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_clamped_offset int := greatest(-720, least(720, p_tz_offset_min));
  v_local_now timestamptz := now() - (v_clamped_offset * interval '1 minute');
  v_today date := v_local_now::date;
  v_day_start timestamptz := date_trunc('day', v_local_now) + (v_clamped_offset * interval '1 minute');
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

-- ----------------------------------------------------------------------------
-- H-09: future_letters.unlock_at had no CHECK. seal_letter() (migration
-- 0037) always sets it to now() + 30 days, so this is defense-in-depth, not
-- a live bypass — but if a policy or write path were ever reinstated, a
-- past unlock_at would "unseal" a letter immediately. NOT VALID: existing
-- rows were all written by the trusted seal_letter() path already, but
-- there's no need to force a validation pass over historical data to add a
-- forward-looking guard.
-- ----------------------------------------------------------------------------
alter table public.future_letters drop constraint if exists future_letters_unlock_at_future;
alter table public.future_letters
  add constraint future_letters_unlock_at_future check (unlock_at > created_at) not valid;

-- ----------------------------------------------------------------------------
-- M-10: content_reports.target_id is polymorphic (posts or replies), so a
-- real FOREIGN KEY isn't possible directly. Cleanup trigger instead: when a
-- post or reply is deleted, delete any reports pointing at it, so reports
-- can't silently orphan.
-- ----------------------------------------------------------------------------
create or replace function public.cleanup_orphaned_reports()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.content_reports where target_id = old.id;
  return old;
end;
$$;

drop trigger if exists cleanup_reports_on_post_delete on public.posts;
create trigger cleanup_reports_on_post_delete
  after delete on public.posts
  for each row execute function public.cleanup_orphaned_reports();

drop trigger if exists cleanup_reports_on_reply_delete on public.replies;
create trigger cleanup_reports_on_reply_delete
  after delete on public.replies
  for each row execute function public.cleanup_orphaned_reports();

-- ----------------------------------------------------------------------------
-- M-12: bump_streak()'s daily "did I already check in today" query has run
-- an unindexed scan against checkins on every single check-in since launch.
-- ----------------------------------------------------------------------------
create index if not exists idx_checkins_user_goal_created
  on public.checkins (user_id, goal, created_at);

-- ----------------------------------------------------------------------------
-- M-14: display_name had no length bound — every other user-visible text
-- field in this schema does (posts/replies 1000, journal 20000, wins 2000,
-- letters 5000). NOT VALID for the same "don't force-validate historical
-- data" reasoning as the others above.
-- ----------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_display_name_length;
alter table public.profiles
  add constraint profiles_display_name_length
  check (char_length(display_name) between 1 and 100) not valid;

-- ----------------------------------------------------------------------------
-- L-05: child_locations.accuracy_m had no sanity bound.
-- ----------------------------------------------------------------------------
alter table public.child_locations drop constraint if exists child_locations_accuracy_positive;
alter table public.child_locations
  add constraint child_locations_accuracy_positive
  check (accuracy_m is null or (accuracy_m >= 0 and accuracy_m <= 100000)) not valid;

-- ----------------------------------------------------------------------------
-- M-08: nine append-only rate-limit tracking tables (challenge_generations,
-- verification_question_generations, guardian_code_redemption_attempts,
-- journal_prompt_generations, weekly_reflection_generations,
-- letter_seal_attempts, location_write_attempts, content_write_attempts,
-- and this migration doesn't add a tenth) grow forever since every read
-- filters by a recent time window and nothing ever deletes old rows.
-- A callable cleanup function, not a cron job — this schema has no existing
-- pg_cron usage anywhere, so scheduling this is a manual step (Supabase
-- dashboard -> Database -> Cron, or an external scheduled invocation of
-- this RPC) rather than something this migration can safely assume is
-- available on every environment it runs against.
-- ----------------------------------------------------------------------------
create or replace function public.cleanup_old_rate_limit_rows()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.challenge_generations where created_at < now() - interval '30 days';
  delete from public.verification_question_generations where created_at < now() - interval '30 days';
  delete from public.guardian_code_redemption_attempts where created_at < now() - interval '30 days';
  delete from public.journal_prompt_generations where created_at < now() - interval '30 days';
  delete from public.weekly_reflection_generations where created_at < now() - interval '30 days';
  delete from public.letter_seal_attempts where created_at < now() - interval '30 days';
  delete from public.location_write_attempts where created_at < now() - interval '30 days';
  delete from public.content_write_attempts where created_at < now() - interval '30 days';
end;
$$;
-- Internal/ops only — never callable by app users.
revoke execute on function public.cleanup_old_rate_limit_rows() from public, authenticated;

-- ----------------------------------------------------------------------------
-- M-09: enforce_content_rate_limit() reads the count and inserts the
-- tracking row as two separate statements — under READ COMMITTED, two
-- concurrent inserts to the same table by the same user could both read a
-- pre-limit count and both proceed. The report's own impact note is right
-- that this is minor (limits are generous, so overshoot is at most 1-2 rows
-- per race), but the fix is cheap: a per-(user, table) transaction-scoped
-- advisory lock serializes concurrent calls for the same owner+table
-- without needing to lock any real row (there's no single row to lock — the
-- check is a COUNT over a time window). hashtextextended gives a stable
-- 64-bit lock key from the two-part identity; pg_advisory_xact_lock
-- auto-releases at transaction end, same lifetime as everything else here.
--
-- L-07: the owner-column lookup used to go through to_jsonb(new)->>'col',
-- which reads whichever of author_id/user_id happens to exist BY NAME on
-- the row, regardless of type — a future table with an unrelated column
-- named user_id (not a uuid, or not the row's owner) would silently extract
-- the wrong value instead of erroring. TG_TABLE_NAME is fixed at trigger
-- creation (see the five `create trigger` statements below/in 0048) and is
-- switched on explicitly here instead, so each table reads its real,
-- statically-known owner column with its real type.
-- ----------------------------------------------------------------------------
create or replace function public.enforce_content_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner  uuid;
  v_limit  int;
  v_window interval := interval '10 minutes';
  v_cnt    int;
begin
  case TG_TABLE_NAME
    when 'posts', 'replies' then
      v_owner := new.author_id;
    when 'checkins', 'wins', 'journal_entries' then
      v_owner := new.user_id;
    else
      raise exception 'enforce_content_rate_limit: unrecognized table %', TG_TABLE_NAME;
  end case;
  if v_owner is null then
    raise exception 'Could not determine content owner for rate limiting.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || ':' || TG_TABLE_NAME, 0));

  -- Generous enough that no real usage pattern in this app ever approaches
  -- it (a human doing today's actual check-in/post/journal entry), tight
  -- enough to stop a scripted flood.
  v_limit := case TG_TABLE_NAME
    when 'posts' then 10
    else 20
  end;

  select count(*) into v_cnt
  from public.content_write_attempts
  where user_id = v_owner and table_name = TG_TABLE_NAME and created_at >= now() - v_window;

  if v_cnt >= v_limit then
    raise exception 'Too many % — please slow down and try again in a few minutes.', TG_TABLE_NAME;
  end if;

  insert into public.content_write_attempts (user_id, table_name) values (v_owner, TG_TABLE_NAME);
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- M-02: delete-account+api.ts had no application-level rate limit of its
-- own (only Supabase's own rate limiting on the password-verification call
-- it makes first) — every other sensitive write path in this schema
-- (guardian codes, location, content) has an explicit limit. Same
-- "SECURITY DEFINER RPC does the check+insert atomically" pattern as
-- record_location() (migration 0038): the route calls this first and bails
-- out before ever reaching admin.auth.admin.deleteUser() if the caller has
-- already made 3 attempts in the last hour.
-- ----------------------------------------------------------------------------
create table if not exists public.account_deletion_attempts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.account_deletion_attempts enable row level security;
-- No client-facing policies at all — only check_account_deletion_rate_limit()
-- (SECURITY DEFINER) touches this table.

create or replace function public.check_account_deletion_rate_limit()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_cnt  int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select count(*) into v_cnt
  from public.account_deletion_attempts
  where user_id = v_user and created_at >= now() - interval '1 hour';

  if v_cnt >= 3 then
    raise exception 'Too many account deletion attempts. Please wait an hour and try again.';
  end if;

  insert into public.account_deletion_attempts (user_id) values (v_user);
end;
$$;

revoke execute on function public.check_account_deletion_rate_limit() from public;
grant  execute on function public.check_account_deletion_rate_limit() to authenticated;

-- ----------------------------------------------------------------------------
-- M-11 / L-06: no audit trail existed for the two most irreversible/sensitive
-- admin-facing events in the schema — a user deleting their own account, and
-- an operator toggling the permanent community_banned flag. Every other
-- security-relevant action (XP awards, streak changes, guardian code
-- redemptions) already has a dedicated tracking table; this is the general-
-- purpose one for events that don't fit an existing per-feature table.
--
-- user_id is `on delete set null`, not cascade: an account-deletion audit
-- row that itself got deleted BY the account deletion it's recording would
-- defeat the entire point. actor_id inside metadata preserves who it was
-- even after user_id is nulled out by the cascade.
-- ----------------------------------------------------------------------------
create table if not exists public.security_audit_log (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles(id) on delete set null,
  action     text not null,
  metadata   jsonb,
  created_at timestamptz not null default now()
);
alter table public.security_audit_log enable row level security;
-- No client-facing policies at all (Bucket C posture, migration 0026) — only
-- log_security_event() (below) and the community_banned trigger write here,
-- and nothing reads it back through the client API today.

create index if not exists idx_security_audit_log_user_created
  on public.security_audit_log (user_id, created_at);

create or replace function public.log_security_event(p_action text, p_metadata jsonb default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  insert into public.security_audit_log (user_id, action, metadata)
  values (v_user, p_action, coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('actor_id', v_user));
end;
$$;

revoke execute on function public.log_security_event(text, jsonb) from public;
grant  execute on function public.log_security_event(text, jsonb) to authenticated;

-- L-06: logs every change to profiles.community_banned regardless of how it
-- was made (dashboard SQL editor, a future admin tool, etc.) — a trigger
-- fires on the real column write itself, so there's no separate code path to
-- keep in sync with whatever sets the flag.
create or replace function public.log_community_banned_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.community_banned is distinct from old.community_banned then
    insert into public.security_audit_log (user_id, action, metadata)
    values (
      new.id,
      'community_banned_changed',
      jsonb_build_object('from', old.community_banned, 'to', new.community_banned)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_log_community_banned_change on public.profiles;
create trigger trg_log_community_banned_change
  after update on public.profiles
  for each row execute function public.log_community_banned_change();

-- ----------------------------------------------------------------------------
-- M-07: the escalating community moderation timeout (warn -> 1min -> 5min ->
-- 30min -> 24hr) lived entirely in client AsyncStorage (eq_mod_strikes_v1) —
-- clearing local data, reinstalling, or logging in on another device fully
-- reset it, while the SEPARATE permanent community_banned flag stayed
-- server-side. Moves just the escalating part server-side too, in the same
-- "RPC does the read+write atomically, RLS stays read-only" shape as every
-- other rate-limit/strike table in this schema. The escalation ladder
-- mirrors lib/moderation.ts's old ESCALATION_MS exactly (index = strike
-- count: 1st strike -> no delay, 2nd -> 1min, 3rd -> 5min, 4th -> 30min,
-- 5th+ -> 24hr); a self-harm match still never escalates the timeout — it's
-- about routing to Support, not punishing — matching the client's old
-- special-cased branch exactly.
-- ----------------------------------------------------------------------------
create table if not exists public.user_moderation_strikes (
  user_id       uuid primary key references public.profiles(id) on delete cascade,
  strikes       int not null default 0,
  blocked_until timestamptz,
  updated_at    timestamptz not null default now()
);
alter table public.user_moderation_strikes enable row level security;
drop policy if exists user_moderation_strikes_owner_read on public.user_moderation_strikes;
create policy user_moderation_strikes_owner_read on public.user_moderation_strikes
  for select using (user_id = auth.uid());
-- No insert/update/delete policy — only record_moderation_strike() (below)
-- ever writes here.

create or replace function public.record_moderation_strike(p_category text)
returns table(strikes int, blocked_until timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user     uuid := auth.uid();
  v_strikes  int;
  v_blocked  timestamptz;
  v_delay    interval;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  if p_category = 'selfharm' then
    insert into public.user_moderation_strikes (user_id)
    values (v_user)
    on conflict (user_id) do update set updated_at = now()
    returning public.user_moderation_strikes.strikes, public.user_moderation_strikes.blocked_until
    into v_strikes, v_blocked;
    return query select v_strikes, v_blocked;
  end if;

  insert into public.user_moderation_strikes (user_id, strikes)
  values (v_user, 1)
  on conflict (user_id) do update
    set strikes = public.user_moderation_strikes.strikes + 1, updated_at = now()
  returning public.user_moderation_strikes.strikes into v_strikes;

  v_delay := case least(v_strikes, 5)
    when 1 then interval '0'
    when 2 then interval '1 minute'
    when 3 then interval '5 minutes'
    when 4 then interval '30 minutes'
    else interval '24 hours'
  end;
  v_blocked := case when v_delay > interval '0' then now() + v_delay else null end;

  update public.user_moderation_strikes set blocked_until = v_blocked where user_id = v_user;

  return query select v_strikes, v_blocked;
end;
$$;

revoke execute on function public.record_moderation_strike(text) from public;
grant  execute on function public.record_moderation_strike(text) to authenticated;

create or replace function public.get_moderation_state()
returns table(strikes int, blocked_until timestamptz)
language sql
security definer
set search_path = public, pg_temp
stable
as $$
  select coalesce(s.strikes, 0), s.blocked_until
  from (select auth.uid() as uid) u
  left join public.user_moderation_strikes s on s.user_id = u.uid;
$$;

revoke execute on function public.get_moderation_state() from public;
grant  execute on function public.get_moderation_state() to authenticated;
