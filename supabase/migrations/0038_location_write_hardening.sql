-- ============================================================================
-- Equilibre — Location Write Rate Limit + Real Pruning (Migration 0038)
-- ----------------------------------------------------------------------------
-- HIGH fix. app/api/location+api.ts's POST handler had two gaps:
--   1. No rate limiting at all — a script holding a valid child session
--      could insert unbounded rows into child_locations.
--   2. Its own comment claimed "Best-effort prune: keep only the last 50
--      points per user" but no pruning code actually existed — the comment
--      was aspirational, not implemented, so the table just grows forever.
--
-- Real client usage (app/family.tsx) only ever posts one location update at
-- the moment a child flips share_location on — this isn't a polling loop —
-- so a generous-but-real cap costs legitimate usage nothing.
--
-- Both fixed together in one SECURITY DEFINER function so the insert and
-- the prune happen atomically, same reasoning as every other write path in
-- this schema (RPC does the real work; RLS on the raw table stays minimal
-- or absent).
-- ============================================================================

create table if not exists public.location_write_attempts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.location_write_attempts enable row level security;
-- No policies at all: only record_location() (SECURITY DEFINER) touches this table.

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

  -- Real implementation of the prune the API route's comment always claimed:
  -- keep only the most recent 50 points for this user.
  delete from public.child_locations
  where user_id = v_user
    and id not in (
      select id from public.child_locations
      where user_id = v_user
      order by captured_at desc
      limit 50
    );
end;
$$;
grant execute on function public.record_location(double precision, double precision, double precision) to authenticated;

-- The raw table no longer needs a client-facing INSERT policy now that
-- record_location() is the only write path.
drop policy if exists loc_owner_write on public.child_locations;
