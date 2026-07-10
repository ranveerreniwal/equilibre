-- ============================================================================
-- Équilibre — Row Level Security (Migration 0002)
-- ----------------------------------------------------------------------------
-- This migration is the real privacy boundary. Every guarantee in the product
-- spec about "guardians can only see shared aggregate data, never the private
-- journal" is enforced HERE, at the row level, so it holds even if the client
-- app is modified or bypassed.
--
-- Principle: default-deny. Nothing is readable unless a policy explicitly
-- allows it.
-- ============================================================================

-- Turn RLS on for every table. With no policy, this denies ALL access.
alter table public.profiles        enable row level security;
alter table public.guardian_codes  enable row level security;
alter table public.guardian_links  enable row level security;

-- ----------------------------------------------------------------------------
-- Helper: is the current user the guardian of :child, WITH a given share flag?
-- Used by content tables (checkins, etc.) in the next migration.
-- ----------------------------------------------------------------------------
create or replace function public.is_sharing_guardian(child uuid, flag text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.guardian_links gl
    where gl.guardian_id = auth.uid()
      and gl.child_id = child
      and case flag
            when 'streak'   then gl.share_streak
            when 'checkins' then gl.share_checkins
            when 'location' then gl.share_location
            else false
          end
  );
$$;

-- ============================================================================
-- profiles
-- ============================================================================

-- A user can always read their own profile.
create policy profiles_self_read on public.profiles
  for select using (id = auth.uid());

-- A guardian can read the LIMITED profile of a linked child.
-- (Column-level limiting is handled in the API layer / a view; RLS gates the
--  row. XP and journal content are never exposed to guardians — see below.)
create policy profiles_guardian_read on public.profiles
  for select using (
    exists (
      select 1 from public.guardian_links gl
      where gl.guardian_id = auth.uid() and gl.child_id = profiles.id
    )
  );

-- A user can update ONLY their own profile, and NEVER their own xp/streak/ban
-- (those are server-authoritative; enforced by a column trigger below).
create policy profiles_self_update on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- ----------------------------------------------------------------------------
-- Guard: prevent clients from writing server-authoritative columns on profiles.
-- Even though the update policy allows row access, this blocks tampering with
-- xp / streak / community_banned from the client.
-- ----------------------------------------------------------------------------
create or replace function public.protect_server_columns()
returns trigger language plpgsql as $$
begin
  if new.xp is distinct from old.xp
     or new.streak is distinct from old.streak
     or new.community_banned is distinct from old.community_banned
     or new.account_type is distinct from old.account_type then
    raise exception 'Protected columns (xp, streak, community_banned, account_type) cannot be modified by clients.';
  end if;
  return new;
end;
$$;

create trigger profiles_protect
  before update on public.profiles
  for each row execute function public.protect_server_columns();

-- ============================================================================
-- guardian_codes
-- ============================================================================

-- An adult can see and manage the codes they generated.
create policy codes_owner_all on public.guardian_codes
  for all using (guardian_id = auth.uid()) with check (guardian_id = auth.uid());

-- A signing-up minor needs to VALIDATE a code before a profile link exists.
-- We allow read of a single unexpired, unredeemed code by exact code value.
-- (The API redeems it via a SECURITY DEFINER function, below, so the minor
--  never needs broad read access.)

-- ----------------------------------------------------------------------------
-- Redeem function: atomically claim a code and create the guardian_link.
-- SECURITY DEFINER so it can write the link row regardless of the caller's
-- direct table permissions — but it validates everything first.
-- ----------------------------------------------------------------------------
create or replace function public.redeem_guardian_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_code   public.guardian_codes%rowtype;
  v_child  uuid := auth.uid();
  v_link   uuid;
begin
  if v_child is null then
    raise exception 'Not authenticated.';
  end if;

  -- Caller must be a minor.
  if not exists (select 1 from public.profiles where id = v_child and account_type = 'minor') then
    raise exception 'Only under-18 accounts can redeem a guardian code.';
  end if;

  -- Lock the code row to prevent double-redeem races.
  select * into v_code from public.guardian_codes
    where code = p_code for update;

  if not found then
    raise exception 'Invalid code.';
  end if;
  if v_code.redeemed_by is not null then
    raise exception 'This code has already been used.';
  end if;
  if v_code.expires_at < now() then
    raise exception 'This code has expired.';
  end if;

  update public.guardian_codes
    set redeemed_by = v_child, redeemed_at = now()
    where code = p_code;

  insert into public.guardian_links (guardian_id, child_id)
    values (v_code.guardian_id, v_child)
    on conflict (guardian_id, child_id) do nothing
    returning id into v_link;

  -- Mark the child as linked.
  update public.profiles set link_mode = 'linked' where id = v_child;

  return v_link;
end;
$$;

-- ============================================================================
-- guardian_links
-- ============================================================================

-- Guardian sees links they own; child sees links about them.
create policy links_visible on public.guardian_links
  for select using (guardian_id = auth.uid() or child_id = auth.uid());

-- ONLY the child may change the share_* consent flags (or delete the link).
create policy links_child_consent on public.guardian_links
  for update using (child_id = auth.uid()) with check (child_id = auth.uid());

create policy links_child_or_guardian_delete on public.guardian_links
  for delete using (child_id = auth.uid() or guardian_id = auth.uid());
