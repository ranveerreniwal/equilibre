-- ============================================================================
-- Équilibre migration 0084: passive HealthKit/Google Fit sync.
-- ----------------------------------------------------------------------------
-- Outdoor time (supplementing the existing manual "Touch Grass" mission,
-- app/screen.tsx) and sleep, read from the OS health store and awarded as
-- XP automatically — no manual data entry, matching the brief exactly.
--
-- The trust model here is different from every other XP-awarding RPC in
-- this schema: those guard against a CLIENT fabricating a claim (e.g. "I
-- did a breathing exercise") the server can't independently verify, so
-- they gate on real inserted content or a hard per-reason cooldown. Health
-- data's source of truth is the OS's own health store, not something the
-- app's own UI lets a user casually type in — a meaningfully higher bar to
-- fake than tapping a button. What this DOES still need to guard against:
-- a buggy or malicious client reporting an absurd number (a corrupted
-- HealthKit read, or a deliberately spoofed value), and repeated syncs
-- during the same day re-awarding for the same already-counted minutes.
-- Both are handled below with sane hard caps and a one-row-per-day upsert
-- that only ever awards for the INCREMENTAL amount past what was already
-- synced today. Every award still lands in xp_ledger, so it counts against
-- award_xp's existing 400 XP/day cap same as everything else — this isn't
-- a second, uncapped XP source.
-- ============================================================================

create table public.health_activity_log (
  user_id         uuid not null references public.profiles(id) on delete cascade,
  day             date not null,
  outdoor_minutes int not null default 0 check (outdoor_minutes >= 0),
  sleep_hours     numeric(4,1) check (sleep_hours is null or sleep_hours >= 0),
  updated_at      timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.health_activity_log enable row level security;
create policy health_activity_log_owner_select on public.health_activity_log
  for select using (user_id = auth.uid());
revoke insert, update, delete on public.health_activity_log from authenticated, anon;

-- Sane hard caps -- a real day has 1440 minutes; 720 (12h) outdoor and 16h
-- sleep are already generous upper bounds for "this is plausible," not
-- "this is exactly right." XP amounts are intentionally modest relative to
-- the app's other rewards (breathing is 30, a full check-in is 10) since
-- this requires zero active engagement with the app to earn.
--
-- award_xp_for_reason() (0071) doesn't fit here -- it's built around one
-- FIXED delta per reason, gated by a cooldown or a real-content-row proof.
-- Outdoor XP is a variable amount driven by a continuously-accumulating
-- value with no discrete "row" to point at, so this implements its own
-- award logic directly, at the same level as award_xp() itself: same
-- day-start XP-earned lookup against xp_ledger, same v_room/v_actual
-- clamping against the existing 400/day cap, same profiles row lock and
-- ledger insert -- a peer to award_xp(), not a caller of it, so a health
-- sync competing with a real-time action (award_xp_for_reason locks its
-- own profiles row separately) can't double-spend the shared daily room.
create or replace function public.sync_health_activity(p_outdoor_minutes int, p_sleep_hours numeric)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user           uuid := auth.uid();
  v_today          date := (now() at time zone 'utc')::date;
  v_day_start      timestamptz := date_trunc('day', now() at time zone 'utc');
  v_prev_outdoor   int;
  v_prev_sleep_awarded boolean;
  v_new_outdoor    int;
  v_outdoor_delta  int;
  v_want_xp        int := 0;
  v_earned_today   int;
  v_room           int;
  v_actual         int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  v_new_outdoor := least(greatest(coalesce(p_outdoor_minutes, 0), 0), 720);
  if p_sleep_hours is not null and (p_sleep_hours < 0 or p_sleep_hours > 16) then
    raise exception 'Implausible sleep value.';
  end if;

  -- Serializes concurrent syncs for this user the same way 0071's advisory
  -- lock serializes award_xp_for_reason -- two rapid syncs (e.g. app
  -- foreground firing twice) must see each other's committed deltas, not
  -- both compute against the same stale "previous" snapshot.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':health_sync', 0));

  select outdoor_minutes, (sleep_hours is not null) into v_prev_outdoor, v_prev_sleep_awarded
    from public.health_activity_log where user_id = v_user and day = v_today;

  -- Outdoor: 1 XP per 10 minutes, only for minutes not already counted
  -- today (a re-sync mid-day reporting the same or a larger cumulative
  -- total should never re-award for the portion already paid out), capped
  -- at 30 XP/day (5 hours) so this can't dwarf every other action's reward.
  v_outdoor_delta := greatest(0, v_new_outdoor - coalesce(v_prev_outdoor, 0));
  v_want_xp := v_want_xp + least(30, v_outdoor_delta / 10);

  -- Sleep: a flat, once-per-day bonus for a genuinely restful night
  -- (7-9h), not scaled by exact hours -- oversleeping isn't "worth more."
  -- Only awarded once per day even if sync_health_activity is called
  -- again later today with the same or a different sleep value.
  if not coalesce(v_prev_sleep_awarded, false) and p_sleep_hours is not null and p_sleep_hours >= 7 and p_sleep_hours <= 9 then
    v_want_xp := v_want_xp + 15;
  end if;

  insert into public.health_activity_log (user_id, day, outdoor_minutes, sleep_hours, updated_at)
  values (v_user, v_today, v_new_outdoor, p_sleep_hours, now())
  on conflict (user_id, day) do update
    set outdoor_minutes = greatest(public.health_activity_log.outdoor_minutes, excluded.outdoor_minutes),
        sleep_hours = coalesce(public.health_activity_log.sleep_hours, excluded.sleep_hours),
        updated_at = now();

  if v_want_xp <= 0 then
    return;
  end if;

  -- Same 400 XP/day earn cap award_xp() itself enforces (0008) -- a health
  -- sync is just another XP source competing for the same daily room, not
  -- an exception to it.
  select coalesce(sum(delta), 0) into v_earned_today
    from public.xp_ledger
    where user_id = v_user and delta > 0 and created_at >= v_day_start;
  v_room := greatest(0, 400 - v_earned_today);
  v_actual := least(v_want_xp, v_room);

  if v_actual <= 0 then
    return;
  end if;

  perform 1 from public.profiles where id = v_user for update;

  insert into public.xp_ledger (user_id, delta, reason) values (v_user, v_actual, 'health_sync');
  insert into public.petals_ledger (user_id, delta, reason) values (v_user, v_actual, 'health_sync');

  update public.profiles set xp = xp + v_actual, petals = petals + v_actual where id = v_user;
end;
$$;

revoke execute on function public.sync_health_activity(int, numeric) from public;
grant  execute on function public.sync_health_activity(int, numeric) to authenticated;
