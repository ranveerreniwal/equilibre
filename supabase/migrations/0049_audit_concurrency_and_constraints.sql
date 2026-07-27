-- Equilibre migration 0049: concurrency locks, guards, and data constraints
-- from the July 2026 security audit report.
-- ----------------------------------------------------------------------------
-- NOTE on the audit's C1 (claim_reflection_streak "double petal award"): that
-- framing does not hold up. petals_ledger is a pure audit log — nothing in
-- this codebase ever sums it to compute a balance (grepped: zero references
-- outside the ledger-writing functions themselves; the one sum(delta) in
-- this schema is award_xp()'s xp_ledger daily-cap check, unrelated). Writing
-- both a ledger row AND profiles.petals in the same call is the established,
-- correct pattern — award_xp() itself (migration 0008) does exactly the
-- same "insert ledger + update profiles.petals" pair. Removing the direct
-- UPDATE, as the report's suggested fix proposed, would have made petals
-- stop being credited at all and broken the pattern for no reason.
--
-- What IS real in C1: the eligibility read at the top of
-- claim_reflection_streak() (reflection_streak_claimed_at) has no FOR UPDATE,
-- so two concurrent calls could both see themselves as eligible and both
-- award the 100 Petals once each — a genuine race, just not the one
-- described. Fixed below by locking that row first.
-- ----------------------------------------------------------------------------

-- C1 (real part): lock the profiles row before the eligibility check so a
-- concurrent second call blocks until the first commits, then correctly
-- sees reflection_streak_claimed_at already updated.
create or replace function public.claim_reflection_streak()
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_last_claim date;
  v_day date;
  v_qualifies boolean := true;
  v_i int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select reflection_streak_claimed_at into v_last_claim
    from public.profiles where id = v_user for update;
  if v_last_claim is not null and v_today - v_last_claim < 7 then
    return 0;
  end if;

  for v_i in 0..6 loop
    v_day := v_today - v_i;
    if not exists (
      select 1 from public.wins
      where user_id = v_user and (created_at at time zone 'utc')::date = v_day
    ) or not exists (
      select 1 from public.journal_entries
      where user_id = v_user and (created_at at time zone 'utc')::date = v_day
    ) then
      v_qualifies := false;
      exit;
    end if;
  end loop;

  if not v_qualifies then
    return 0;
  end if;

  update public.profiles set reflection_streak_claimed_at = v_today where id = v_user;
  insert into public.petals_ledger (user_id, delta, reason) values (v_user, 100, 'reflection_streak_7');
  update public.profiles set petals = petals + 100 where id = v_user;

  return 100;
end;
$$;

-- C2: lock the challenge row before checking completed_at, so a concurrent
-- second call for the same challenge_id blocks until the first commits and
-- then correctly sees it already completed, instead of both passing the
-- guard and both awarding XP.
create or replace function public.complete_challenge(p_challenge_id uuid, p_reflection jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_owner uuid;
  v_kind text;
  v_completed_at timestamptz;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select user_id, kind, completed_at into v_owner, v_kind, v_completed_at
  from public.challenges where id = p_challenge_id for update;

  if v_owner is null or v_owner <> v_user then raise exception 'Challenge not found.'; end if;
  if v_kind <> 'manual' then raise exception 'This challenge auto-completes — nothing to confirm here.'; end if;
  if v_completed_at is not null then raise exception 'Already completed.'; end if;
  if p_reflection is null or p_reflection = '{}'::jsonb then raise exception 'A reflection answer is required.'; end if;

  return public._complete_challenge_core(p_challenge_id, p_reflection);
end;
$$;

-- H5: the daily-cap check sums xp_ledger, which has no single row to lock —
-- so instead lock the profiles row FIRST (before that sum), which serializes
-- every concurrent award_xp() call for the same user and makes the ledger
-- sum safe to trust, without needing a lock on the ledger itself.
create or replace function public.award_xp(p_delta int, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_new  int;
  v_earned_today int;
  v_room int;
  v_actual int;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_delta <= 0 then raise exception 'award_xp expects a positive delta.'; end if;

  -- Locks this user's row for the rest of the transaction, serializing
  -- concurrent award_xp() calls so the xp_ledger sum below can't be computed
  -- twice against the same pre-cap state.
  select xp into v_new from public.profiles where id = v_user for update;

  select coalesce(sum(delta), 0) into v_earned_today
    from public.xp_ledger
    where user_id = v_user and delta > 0 and created_at >= v_day_start;

  v_room := greatest(0, 400 - v_earned_today);
  v_actual := least(p_delta, v_room);

  if v_actual > 0 then
    insert into public.xp_ledger (user_id, delta, reason) values (v_user, v_actual, p_reason);
    insert into public.petals_ledger (user_id, delta, reason) values (v_user, v_actual, p_reason);

    update public.profiles
      set xp = xp + v_actual, petals = petals + v_actual
      where id = v_user
      returning xp into v_new;
  end if;

  return v_new;
end;
$$;

-- H6: community_alias_for() accepted an arbitrary uuid[] with no size cap —
-- add a guard so it can't be used to enumerate the whole profiles table in
-- one call.
create or replace function public.community_alias_for(p_ids uuid[])
returns table(id uuid, community_alias text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.community_alias
  from public.profiles p
  where p.id = any(p_ids)
    and array_length(p_ids, 1) <= 100;
$$;

-- H8 (partial — see note): time-based retention on top of the existing
-- count-based prune, plus purge-on-revoke. Doesn't cover "child turns 18"
-- (nothing tracks that transition continuously and this project has no
-- scheduled-job infrastructure to check it periodically) — flagged as a
-- real remaining gap, not silently closed.
create or replace function public.record_location(p_lat double precision, p_lng double precision, p_accuracy double precision default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user       uuid := auth.uid();
  v_recent_cnt int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'Coordinates out of range.';
  end if;

  select count(*) into v_recent_cnt
  from public.location_write_attempts
  where user_id = v_user and created_at >= now() - interval '10 minutes';
  if v_recent_cnt >= 20 then
    raise exception 'Too many location updates. Please slow down.';
  end if;
  insert into public.location_write_attempts (user_id) values (v_user);

  insert into public.child_locations (user_id, lat, lng, accuracy_m)
  values (v_user, p_lat, p_lng, p_accuracy);

  delete from public.child_locations
  where user_id = v_user
    and id not in (
      select id from public.child_locations
      where user_id = v_user
      order by captured_at desc
      limit 50
    );

  -- Time-based retention: even within the 50-point cap, nothing older than
  -- 90 days should linger.
  delete from public.child_locations
  where user_id = v_user and captured_at < now() - interval '90 days';
end;
$$;

-- H8: purge location history the moment a child turns sharing off, rather
-- than letting it sit until the 50-point cap or 90-day TTL catches up.
create or replace function public.purge_location_on_share_revoke()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.share_location = true and new.share_location = false then
    delete from public.child_locations where user_id = new.child_id;
  end if;
  return new;
end;
$$;

drop trigger if exists purge_location_on_revoke on public.guardian_links;
create trigger purge_location_on_revoke
  after update of share_location on public.guardian_links
  for each row execute function public.purge_location_on_share_revoke();

-- M27: bounds on birth_year — no CHECK existed, so 0/9999/negative were all
-- accepted. Added NOT VALID: this enforces the rule for every new write from
-- now on without requiring every existing row to already satisfy it (a stray
-- old test row with bad data would otherwise fail the whole migration).
-- Run `alter table public.profiles validate constraint profiles_birth_year_bounds;`
-- later, once existing data is confirmed clean, to make it fully retroactive.
alter table public.profiles
  add constraint profiles_birth_year_bounds
  check (birth_year is null or birth_year between 1900 and extract(year from now())::int)
  not valid;

-- M28 / L9: content validation on focus_areas, and coordinate sanity on
-- child_locations (grouped here since both are simple additive CHECKs).
-- Also NOT VALID for the same reason as above.
alter table public.profiles
  add constraint profiles_focus_areas_valid
  check (
    focus_areas is null
    or (
      array_length(focus_areas, 1) <= 5
      and focus_areas <@ array['tobacco','alcohol','mind','study','screen']::text[]
    )
  )
  not valid;

alter table public.child_locations
  add constraint child_locations_lat_range check (lat between -90 and 90) not valid,
  add constraint child_locations_lng_range check (lng between -180 and 180) not valid;

-- L10/L11/L12: missing indexes named in the report.
create index if not exists petals_ledger_user_created_idx
  on public.petals_ledger (user_id, created_at);
create index if not exists xp_ledger_daily_idx
  on public.xp_ledger (user_id, delta, created_at) where delta > 0;
create index if not exists content_reports_reporter_idx
  on public.content_reports (reporter_id, target_type, target_id);

-- L16: touch_updated_at() was the one function in this schema without an
-- explicit search_path, inconsistent with the pattern everywhere else.
alter function public.touch_updated_at() set search_path = public, pg_temp;

revoke execute on function public.claim_reflection_streak() from public;
grant  execute on function public.claim_reflection_streak() to authenticated;
revoke execute on function public.complete_challenge(uuid, jsonb) from public;
grant  execute on function public.complete_challenge(uuid, jsonb) to authenticated;
revoke execute on function public.award_xp(int, text) from public;
grant  execute on function public.award_xp(int, text) to authenticated;
revoke execute on function public.community_alias_for(uuid[]) from public;
grant  execute on function public.community_alias_for(uuid[]) to authenticated;
revoke execute on function public.record_location(double precision, double precision, double precision) from public;
grant  execute on function public.record_location(double precision, double precision, double precision) to authenticated;
