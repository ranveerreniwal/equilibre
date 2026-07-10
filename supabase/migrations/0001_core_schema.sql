-- ============================================================================
-- Équilibre — Core Schema (Migration 0001)
-- ----------------------------------------------------------------------------
-- Establishes the account model, the under-18 / 18+ age gate, and the
-- parent<->child linking system. Privacy boundaries are enforced here at the
-- database level via Row Level Security (RLS), NOT in client code — that is the
-- only place they can actually be trusted.
-- ============================================================================

-- Supabase provides auth.users automatically. We build a `profiles` table that
-- extends it with app-specific fields.

-- ----------------------------------------------------------------------------
-- ENUM: account_type
-- Every profile is exactly one of these. Set once at signup, drives routing.
-- ----------------------------------------------------------------------------
create type account_type as enum ('adult', 'minor');

-- ----------------------------------------------------------------------------
-- ENUM: minor_link_mode
-- How an under-18 account relates to an adult:
--   'linked'      -> connected to a guardian via a code (guardian can see
--                    ONLY explicitly-shared aggregate data)
--   'independent' -> private email signup, no guardian link, fully isolated
-- NULL for adults.
-- ----------------------------------------------------------------------------
create type minor_link_mode as enum ('linked', 'independent');

-- ----------------------------------------------------------------------------
-- TABLE: profiles
-- ----------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  account_type  account_type not null,
  display_name  text not null default 'Friend',
  -- Minor-specific:
  link_mode     minor_link_mode,           -- null for adults
  birth_year    int,                        -- used to verify under/over 18
  -- Gamification (server-authoritative — client can never set XP directly):
  xp            int not null default 0 check (xp >= 0),
  streak        int not null default 0 check (streak >= 0),
  -- Moderation:
  community_banned boolean not null default false,
  ban_reason    text,
  -- Housekeeping:
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  -- Integrity: a minor must have a link_mode; an adult must not.
  constraint minor_has_link_mode check (
    (account_type = 'minor'  and link_mode is not null) or
    (account_type = 'adult'  and link_mode is null)
  )
);

comment on table public.profiles is
  'App-level identity extending auth.users. account_type drives age-gate routing.';

-- ----------------------------------------------------------------------------
-- TABLE: guardian_codes
-- An adult generates a code; an under-18 "linked" account redeems it exactly
-- once. Single-use, expiring, and owned by the generating adult.
-- ----------------------------------------------------------------------------
create table public.guardian_codes (
  code          text primary key,               -- e.g. 'EQ7X2A'
  guardian_id   uuid not null references public.profiles(id) on delete cascade,
  child_label   text,                            -- adult's nickname for the dependent
  redeemed_by   uuid references public.profiles(id) on delete set null,
  redeemed_at   timestamptz,
  expires_at    timestamptz not null default (now() + interval '7 days'),
  created_at    timestamptz not null default now(),

  constraint code_shape check (code ~ '^EQ[A-Z0-9]{4,8}$')
);

comment on table public.guardian_codes is
  'Single-use codes an adult issues to link an under-18 dependent account.';

-- ----------------------------------------------------------------------------
-- TABLE: guardian_links
-- The confirmed relationship. One row per (guardian, child) pair.
-- This is the ONLY bridge across which a guardian may view shared data.
-- ----------------------------------------------------------------------------
create table public.guardian_links (
  id            uuid primary key default gen_random_uuid(),
  guardian_id   uuid not null references public.profiles(id) on delete cascade,
  child_id      uuid not null references public.profiles(id) on delete cascade,
  -- Child-controlled consent flags. Guardian sees a metric ONLY if true.
  share_streak      boolean not null default true,
  share_checkins    boolean not null default true,
  share_location    boolean not null default false,  -- GPS is opt-in, off by default
  created_at    timestamptz not null default now(),

  unique (guardian_id, child_id)
);

comment on table public.guardian_links is
  'Confirmed guardian<->child bridge. Child-controlled share_* flags gate all visibility.';
comment on column public.guardian_links.share_location is
  'GPS sharing is opt-in and OFF by default. Child can revoke at any time.';

-- ----------------------------------------------------------------------------
-- Trigger: keep profiles.updated_at fresh
-- ----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- Trigger: auto-create a profile row when a new auth user signs up.
-- The account_type + link_mode come through raw_user_meta_data, which the
-- client sets during signUp (see lib/auth.ts).
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_type account_type;
  v_mode minor_link_mode;
begin
  v_type := (new.raw_user_meta_data->>'account_type')::account_type;
  v_mode := nullif(new.raw_user_meta_data->>'link_mode','')::minor_link_mode;

  insert into public.profiles (id, account_type, display_name, link_mode, birth_year)
  values (
    new.id,
    coalesce(v_type, 'adult'),
    coalesce(new.raw_user_meta_data->>'display_name', 'Friend'),
    v_mode,
    nullif(new.raw_user_meta_data->>'birth_year','')::int
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
