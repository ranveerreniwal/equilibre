-- ============================================================================
-- Équilibre migration 0067: friend connections + cooperative check-in.
-- ----------------------------------------------------------------------------
-- Real new infrastructure, not a reuse of anything — "Trusted Contacts"
-- (app/support.tsx) turned out to be a local-only phone book (name + number
-- for tel:/sms: links), not a real link between two Équilibre accounts, so
-- there was nothing existing to build cooperative check-ins on top of.
--
-- Deliberately the anti-Duolingo-league shape (see the gamification research
-- report this migration follows up on): no ranking, no leaderboard position,
-- no visibility into anything but a plain weekly check-in COUNT for both
-- sides — never journal content, mood scores, or which specific days. A
-- friend can see "you checked in 4 times this week," never what you wrote.
--
-- Invite-code flow instead of a request/accept inbox: sharing a code IS the
-- consent (same reasoning as a Wi-Fi password or a Discord invite link) — a
-- code posted somewhere is a decision to remain the sharer's, since only
-- someone who cares enough to enter it manually acts on it. Simpler than a
-- pending-request UI, no worse for consent than one.
-- ============================================================================

create table public.friend_connections (
  id           uuid primary key default gen_random_uuid(),
  user_a       uuid not null references public.profiles(id) on delete cascade,
  user_b       uuid not null references public.profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  constraint friend_connections_ordered check (user_a < user_b),
  constraint friend_connections_unique unique (user_a, user_b)
);
alter table public.friend_connections enable row level security;
-- Read-only for the two people involved; all writes go through the RPCs
-- below (canonical ordering + the invite-code consent flow can't be
-- expressed as a simple owner-column policy).
create policy friend_connections_participant_read on public.friend_connections
  for select using (auth.uid() = user_a or auth.uid() = user_b);

create table public.friend_invite_codes (
  code       text primary key,
  owner_id   uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);
alter table public.friend_invite_codes enable row level security;
-- No policies at all: only SECURITY DEFINER functions ever touch this table
-- — same pattern as every rate-limit table in this schema. A code must
-- never be readable by anyone except via redeem (which checks the code
-- text itself, not a listing), or it'd be guessable by scanning rows.

-- ----------------------------------------------------------------------------
-- generate_friend_invite_code() — one active code per user; generating a new
-- one invalidates any previous unused code so an old, possibly-shared code
-- can't be redeemed after the owner has already moved on to sharing a fresh
-- one. 6 characters from an unambiguous alphabet (no 0/O/1/I/L) — short
-- enough to read aloud, long enough that scanning for a match isn't
-- practical (36^6 minus ambiguous chars, and each is single-use + expires).
-- ----------------------------------------------------------------------------
create or replace function public.generate_friend_invite_code()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  delete from public.friend_invite_codes where owner_id = v_user;

  loop
    v_code := (
      select string_agg(substr(v_alphabet, (floor(random() * length(v_alphabet)) + 1)::int, 1), '')
      from generate_series(1, 6)
    );
    begin
      insert into public.friend_invite_codes (code, owner_id) values (v_code, v_user);
      exit;
    exception when unique_violation then
      -- Collision on the code itself (not owner_id) — retry with a fresh one.
    end;
  end loop;

  return v_code;
end;
$$;

revoke execute on function public.generate_friend_invite_code() from public;
grant  execute on function public.generate_friend_invite_code() to authenticated;

-- ----------------------------------------------------------------------------
-- redeem_friend_invite_code(code) — single-use (deleted on redemption),
-- expiry-checked, self-redemption blocked. Already-connected is a no-op
-- success (returns the existing friend), not an error — the code might have
-- been re-shared by mistake after already connecting once.
-- ----------------------------------------------------------------------------
create or replace function public.redeem_friend_invite_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := auth.uid();
  v_owner uuid;
  v_a     uuid;
  v_b     uuid;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  delete from public.friend_invite_codes
    where code = upper(trim(p_code)) and expires_at > now()
    returning owner_id into v_owner;

  if v_owner is null then
    raise exception 'That code is invalid or has expired.';
  end if;
  if v_owner = v_user then
    raise exception 'You cannot redeem your own code.';
  end if;

  v_a := least(v_user, v_owner);
  v_b := greatest(v_user, v_owner);

  insert into public.friend_connections (user_a, user_b)
    values (v_a, v_b)
    on conflict (user_a, user_b) do nothing;

  return v_owner;
end;
$$;

revoke execute on function public.redeem_friend_invite_code(text) from public;
grant  execute on function public.redeem_friend_invite_code(text) to authenticated;

-- ----------------------------------------------------------------------------
-- list_friends() — the caller's connections, whichever side they're on.
-- ----------------------------------------------------------------------------
create or replace function public.list_friends()
returns table(friend_id uuid, display_name text, connected_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    case when fc.user_a = auth.uid() then fc.user_b else fc.user_a end as friend_id,
    p.display_name,
    fc.created_at as connected_at
  from public.friend_connections fc
  join public.profiles p
    on p.id = case when fc.user_a = auth.uid() then fc.user_b else fc.user_a end
  where fc.user_a = auth.uid() or fc.user_b = auth.uid()
  order by fc.created_at desc;
$$;

revoke execute on function public.list_friends() from public;
grant  execute on function public.list_friends() to authenticated;

-- ----------------------------------------------------------------------------
-- remove_friend(friend_id) — either side can end the connection.
-- ----------------------------------------------------------------------------
create or replace function public.remove_friend(p_friend_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  delete from public.friend_connections
    where (user_a = least(v_user, p_friend_id) and user_b = greatest(v_user, p_friend_id));
end;
$$;

revoke execute on function public.remove_friend(uuid) from public;
grant  execute on function public.remove_friend(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- weekly_checkin_counts(friend_id) — the one cross-account read this whole
-- feature needs: a plain count of checkins this week for both sides. Verifies
-- a real connection exists first (can't be called against an arbitrary
-- stranger's id). Returns counts only — never rows, never mood/goal/
-- reflection content — checkins RLS still fully applies to everything else;
-- this is the single narrow, intentional exception, and it's aggregate-only.
-- Week = Monday-start UTC, matching this schema's existing weekly-cap
-- conventions (0008's petals week, 0062's best_week_petals) closely enough
-- to not introduce a third differing "week" definition.
-- ----------------------------------------------------------------------------
create or replace function public.weekly_checkin_counts(p_friend_id uuid)
returns table(my_count int, friend_count int)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_week_start timestamptz := date_trunc('week', now() at time zone 'utc');
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  if not exists (
    select 1 from public.friend_connections
    where (user_a = least(v_user, p_friend_id) and user_b = greatest(v_user, p_friend_id))
  ) then
    raise exception 'Not connected with that user.';
  end if;

  return query
    select
      (select count(*)::int from public.checkins where user_id = v_user and created_at >= v_week_start),
      (select count(*)::int from public.checkins where user_id = p_friend_id and created_at >= v_week_start);
end;
$$;

revoke execute on function public.weekly_checkin_counts(uuid) from public;
grant  execute on function public.weekly_checkin_counts(uuid) to authenticated;
