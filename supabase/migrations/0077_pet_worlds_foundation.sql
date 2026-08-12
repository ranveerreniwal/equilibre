-- ============================================================================
-- Équilibre migration 0077: Pets "worlds" system — foundation.
-- ----------------------------------------------------------------------------
-- Phase 1 of a larger, multi-session build (plan: pets-worlds.md). This
-- migration ships ALONE and must be a complete no-op for existing users: it
-- adds the schema + one seeded world ("meadow", containing exactly today's 8
-- species) and makes hatch_egg/buy_egg read from data instead of a hardcoded
-- `case` statement, but nothing about hatch odds, egg cost, or the pet
-- roster changes for anyone. Later worlds are added via small follow-up
-- migrations (insert a pet_worlds row + pet_species rows), not by touching
-- this file or re-declaring hatch_egg's whole body the way 0058/0064 had to.
--
-- Why this was worth doing now rather than continuing the old pattern: every
-- previous species addition required hand-syncing a `case` branch in BOTH
-- lib/petSystem/rarity.ts (client) AND hatch_egg()'s SQL body (server, via a
-- full-function redeclare each time — see 0064's header). That's survivable
-- at 8 species; it stops being survivable once "add a species" becomes a
-- routine, incremental action across many future migrations. Species
-- *component code* (the SVG/motion-engine files) still has to be hardcoded
-- TS — React Native's bundler needs a static, analyzable `lazy(() =>
-- import('./X'))` string, there's no way around that — but the metadata that
-- used to live only in a `case` statement (which world/tier a species
-- belongs to, its default nickname, whether it's actually shippable yet)
-- moves into real tables. Adding a species going forward is one INSERT, not
-- a redeclaration of hatch_egg().
-- ============================================================================

create table public.pet_worlds (
  key                 text primary key,
  name                text not null,
  description         text not null default '',
  sort_order          int not null,
  unlock_kind         text not null default 'free' check (unlock_kind in ('free', 'petals', 'streak')),
  unlock_cost         int,
  unlock_streak_days  int,
  theme_accent        text not null,
  released_at         timestamptz not null default now()
);
alter table public.pet_worlds enable row level security;
create policy pet_worlds_select on public.pet_worlds for select using (true);
-- Reference/catalog data — readable by anyone, writable by no one directly.
-- Same defense-in-depth posture 0072 established for user_pets/user_eggs:
-- don't rely on RLS policy-absence alone to block writes, revoke the table
-- privilege outright.
revoke insert, update, delete on public.pet_worlds from authenticated, anon;

create table public.pet_species (
  species_key   text primary key,
  world_key     text not null references public.pet_worlds(key),
  rarity_tier   text not null,
  default_name  text not null,
  emoji         text not null,
  sort_order    int not null,
  is_built      boolean not null default false
);
alter table public.pet_species enable row level security;
create policy pet_species_select on public.pet_species for select using (true);
revoke insert, update, delete on public.pet_species from authenticated, anon;

create table public.user_unlocked_worlds (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  world_key   text not null references public.pet_worlds(key),
  unlocked_at timestamptz not null default now(),
  primary key (user_id, world_key)
);
alter table public.user_unlocked_worlds enable row level security;
create policy user_unlocked_worlds_owner_select on public.user_unlocked_worlds
  for select using (user_id = auth.uid());
-- No write policy at all — only unlock_world() (SECURITY DEFINER) writes
-- here, same posture as user_eggs after 0072.
revoke insert, update, delete on public.user_unlocked_worlds from authenticated, anon;

alter table public.user_eggs add column if not exists world_key text references public.pet_worlds(key);

-- Seed: exactly today's world/roster, so this migration is behavior-neutral.
insert into public.pet_worlds (key, name, description, sort_order, unlock_kind, theme_accent)
values ('meadow', 'Meadow', 'Where every companion has lived so far.', 0, 'free', '#FF5C93')
on conflict (key) do nothing;

update public.user_eggs set world_key = 'meadow' where world_key is null;
alter table public.user_eggs alter column world_key set not null;

insert into public.pet_species (species_key, world_key, rarity_tier, default_name, emoji, sort_order, is_built) values
  ('cat',     'meadow', 'common',     'Miso',    '🐱', 0, true),
  ('dog',     'meadow', 'common',     'Biscuit', '🐶', 1, true),
  ('rabbit',  'meadow', 'uncommon',   'Pip',     '🐰', 2, true),
  ('frog',    'meadow', 'uncommon',   'Sprout',  '🐸', 3, true),
  ('owl',     'meadow', 'rare',       'Zuri',    '🦉', 4, true),
  ('penguin', 'meadow', 'rare',       'Waddles', '🐧', 5, true),
  ('fox',     'meadow', 'ultra_rare', 'Kiko',    '🦊', 6, true),
  ('panda',   'meadow', 'legendary',  'Bao',     '🐼', 7, true)
on conflict (species_key) do nothing;

-- ----------------------------------------------------------------------------
-- hatch_egg: now rolls species from pet_species instead of a hardcoded case.
-- Same signature, same behavior for 'meadow' eggs (the only kind that exist
-- until a later migration adds a second world) — CREATE OR REPLACE is safe.
-- ----------------------------------------------------------------------------
create or replace function public.hatch_egg(p_egg_id uuid)
returns public.user_pets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user         uuid := auth.uid();
  v_tier         text;
  v_world        text;
  v_species      text;
  v_default_name text;
  v_is_shiny     boolean;
  v_pet          public.user_pets;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  delete from public.user_eggs
    where id = p_egg_id and user_id = v_user
    returning rarity_tier, world_key into v_tier, v_world;
  if v_tier is null then
    raise exception 'Egg not found or already hatched.';
  end if;

  select species_key, default_name into v_species, v_default_name
    from public.pet_species
    where world_key = v_world and rarity_tier = v_tier and is_built
    order by random()
    limit 1;

  if v_species is null then
    -- Defense-in-depth: buy_egg() should already prevent buying a tier with
    -- no hatchable species for that world. If this ever fires, the egg was
    -- already deleted above (atomic claim) rather than left dangling.
    raise exception 'No hatchable species for this world/tier right now.';
  end if;

  -- 1-in-16 (~6.25%) — mirrors lib/petSystem/rarity.ts's SHINY_ODDS_LABEL.
  v_is_shiny := random() < (1.0 / 16);

  insert into public.user_pets (user_id, species_key, rarity, nickname, is_shiny)
  values (v_user, v_species, v_tier, v_default_name, v_is_shiny)
  returning * into v_pet;

  return v_pet;
end;
$$;

revoke execute on function public.hatch_egg(uuid) from public;
grant  execute on function public.hatch_egg(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- buy_egg: gains a required p_world_key argument (a real signature change —
-- Postgres identifies functions by name+arg-types, so `create or replace`
-- with a different signature would ADD a second overload rather than
-- replace the old one, silently leaving the old world-unaware buy_egg(text)
-- callable and bypassing the unlock check entirely. Drop it explicitly.
-- ----------------------------------------------------------------------------
drop function if exists public.buy_egg(text);

create or replace function public.buy_egg(p_world_key text, p_tier text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user        uuid := auth.uid();
  v_unlock_kind text;
  v_cost        int;
  v_id          uuid;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select unlock_kind into v_unlock_kind from public.pet_worlds where key = p_world_key;
  if v_unlock_kind is null then
    raise exception 'Unknown world: %', p_world_key;
  end if;
  if v_unlock_kind <> 'free' and not exists (
    select 1 from public.user_unlocked_worlds where user_id = v_user and world_key = p_world_key
  ) then
    raise exception 'You have not unlocked that world yet.';
  end if;

  -- Tier pricing stays a small hardcoded table on purpose: 5 fixed tiers,
  -- not one entry per species/world, so it doesn't grow with the roster.
  v_cost := case p_tier
    when 'common'     then 50
    when 'uncommon'   then 90
    when 'rare'       then 150
    when 'ultra_rare' then 250
    when 'legendary'  then 400
    else null
  end;
  if v_cost is null then
    raise exception 'Unknown egg tier: %', p_tier;
  end if;

  perform public.spend_petals(v_cost, 'buy_egg_' || p_world_key || '_' || p_tier);

  insert into public.user_eggs (user_id, rarity_tier, source, world_key)
  values (v_user, p_tier, 'petals_purchase', p_world_key)
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.buy_egg(text, text) from public;
grant  execute on function public.buy_egg(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- unlock_world: genuinely data-driven (reads cost/requirement from
-- pet_worlds), no case statement — worlds are "add a row" scale, unlike
-- species. 'meadow' never needs a row here: unlock_kind='free' worlds are
-- always treated as owned by both client and server without one.
-- ----------------------------------------------------------------------------
create or replace function public.unlock_world(p_world_key text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user          uuid := auth.uid();
  v_kind          text;
  v_cost          int;
  v_streak_needed int;
  v_streak        int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select unlock_kind, unlock_cost, unlock_streak_days
    into v_kind, v_cost, v_streak_needed
    from public.pet_worlds where key = p_world_key;
  if v_kind is null then
    raise exception 'Unknown world: %', p_world_key;
  end if;
  if v_kind = 'free' then
    raise exception 'This world is already free to everyone.';
  end if;

  if exists (
    select 1 from public.user_unlocked_worlds where user_id = v_user and world_key = p_world_key
  ) then
    raise exception 'Already unlocked.';
  end if;

  if v_kind = 'petals' then
    perform public.spend_petals(v_cost, 'unlock_world_' || p_world_key);
  elsif v_kind = 'streak' then
    select streak into v_streak from public.profiles where id = v_user;
    if coalesce(v_streak, 0) < v_streak_needed then
      raise exception 'Needs a %-day streak to unlock.', v_streak_needed;
    end if;
  end if;

  insert into public.user_unlocked_worlds (user_id, world_key) values (v_user, p_world_key)
    on conflict do nothing;
end;
$$;

revoke execute on function public.unlock_world(text) from public;
grant  execute on function public.unlock_world(text) to authenticated;

-- ----------------------------------------------------------------------------
-- grant_starter_egg (0061/0074) also inserts into user_eggs and needs
-- world_key now that the column is NOT NULL — otherwise this migration
-- breaks every new signup's onboarding starter-egg grant. Same body as
-- 0074, just adding world_key='meadow' (a new account's first free egg is
-- always from the base world). CREATE OR REPLACE is safe: same signature.
-- ----------------------------------------------------------------------------
create or replace function public.grant_starter_egg()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user    uuid := auth.uid();
  v_id      uuid;
  v_already boolean;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':grant_starter_egg', 0));

  select exists(select 1 from public.user_eggs where user_id = v_user)
      or exists(select 1 from public.user_pets where user_id = v_user)
    into v_already;
  if v_already then
    raise exception 'Starter egg already granted.';
  end if;

  insert into public.user_eggs (user_id, rarity_tier, source, world_key)
  values (v_user, 'common', 'starter_grant', 'meadow')
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.grant_starter_egg() from public;
grant  execute on function public.grant_starter_egg() to authenticated;
