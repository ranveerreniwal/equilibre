-- ============================================================================
-- Equilibre migration 0057: Adopt-Me-style Pets tab.
-- ----------------------------------------------------------------------------
-- Replaces the old local-only, single-companion Study pet (species/name
-- lived only in AsyncStorage, no server row at all) with real ownership:
-- collect multiple pets, hatch them from eggs, grow them through care, and
-- trade with other users. The 8 existing hand-built species components
-- (lib/petSystem/*) are unchanged — this migration only adds the game/
-- ownership layer around them.
--
-- Schema and RPC design reviewed against this file's own established
-- patterns (0026's catalog-price RPCs, 0048's rate-limit trigger, 0049's
-- row-locking fixes) specifically for race conditions:
--   - No `is_active` boolean on user_pets. A single `profiles.active_pet_id`
--     FK structurally cannot represent two "active" pets at once, so
--     set_active_pet needs no extra locking (a boolean flip-all-then-set-one
--     would NOT be race-free under concurrent calls).
--   - hatch_egg claims the egg via `delete ... returning` as its FIRST
--     statement — a double-tap's second call finds nothing to delete.
--   - accept_trade_offer claims the offer via `update ... where status='open'
--     returning` as its first mutating statement (atomic compare-and-swap),
--     so two concurrent acceptors can't both succeed. Ownership of both pets
--     is re-verified live (never trusted from the offer row alone, since
--     ownership can change between offer creation and acceptance), and both
--     pet rows are locked in a fixed id order first to avoid deadlocks.
-- ============================================================================

create table public.user_pets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  species_key   text not null,
  rarity        text not null,
  nickname      text not null,
  growth_stage  int not null default 0 check (growth_stage between 0 and 4),
  care_points   int not null default 0,
  acquired_at   timestamptz not null default now()
);
alter table public.user_pets enable row level security;
create policy user_pets_owner_all on public.user_pets
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.user_eggs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  rarity_tier   text not null,
  source        text not null, -- 'streak_reward' | 'petals_purchase'
  obtained_at   timestamptz not null default now()
);
alter table public.user_eggs enable row level security;
create policy user_eggs_owner_all on public.user_eggs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.profiles
  add column if not exists active_pet_id uuid references public.user_pets(id) on delete set null;

create table public.trade_offers (
  id                  uuid primary key default gen_random_uuid(),
  offer_user_id       uuid not null references public.profiles(id) on delete cascade,
  offer_pet_id        uuid not null references public.user_pets(id) on delete cascade,
  want_rarity         text, -- null = "any rarity accepted"
  status              text not null default 'open' check (status in ('open', 'accepted', 'cancelled')),
  accepted_by_user_id uuid references public.profiles(id),
  accepted_pet_id     uuid references public.user_pets(id),
  created_at          timestamptz not null default now()
);
alter table public.trade_offers enable row level security;
-- Public bulletin board when open; no insert/update/delete policies at all —
-- every write goes through the RPCs below, same posture as xp_ledger/
-- petals_ledger (only SECURITY DEFINER functions write there).
create policy trade_offers_select on public.trade_offers
  for select using (status = 'open' or offer_user_id = auth.uid() or accepted_by_user_id = auth.uid());
-- Defense-in-depth: a pet can't be listed on two open offers at once, even
-- if a client somehow bypassed create_trade_offer's own check.
create unique index trade_offers_one_open_per_pet on public.trade_offers (offer_pet_id) where status = 'open';

-- Reuses migration 0048's generic content-rate-limit trigger (keyed by
-- table name, owner column read generically) to cap trade-offer spam the
-- same way posts/replies/checkins/wins/journal already are.
drop trigger if exists rate_limit_trade_offers on public.trade_offers;
create trigger rate_limit_trade_offers before insert on public.trade_offers
  for each row execute function public.enforce_content_rate_limit();

-- ----------------------------------------------------------------------------
-- create_trade_offer(pet, want_rarity) — verifies ownership and that the
-- pet isn't already listed (belt-and-suspenders with the partial unique
-- index above, which is the real guarantee).
-- ----------------------------------------------------------------------------
create or replace function public.create_trade_offer(p_pet_id uuid, p_want_rarity text default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_id   uuid;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if not exists (select 1 from public.user_pets where id = p_pet_id and user_id = v_user) then
    raise exception 'You do not own that pet.';
  end if;

  insert into public.trade_offers (offer_user_id, offer_pet_id, want_rarity)
  values (v_user, p_pet_id, p_want_rarity)
  returning id into v_id;

  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- cancel_trade_offer(offer) — only the poster, only while still open.
-- ----------------------------------------------------------------------------
create or replace function public.cancel_trade_offer(p_offer_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.trade_offers
    set status = 'cancelled'
    where id = p_offer_id and offer_user_id = auth.uid() and status = 'open';
  if not found then
    raise exception 'Offer not found, not yours, or no longer open.';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- accept_trade_offer(offer, offering_pet) — the atomic swap. See header
-- comment above for the race-condition reasoning behind this exact ordering.
-- ----------------------------------------------------------------------------
create or replace function public.accept_trade_offer(p_offer_id uuid, p_offering_pet_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user         uuid := auth.uid();
  v_offer_user   uuid;
  v_offer_pet    uuid;
  v_want_rarity  text;
  v_offering_rarity text;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select offer_user_id, offer_pet_id, want_rarity
    into v_offer_user, v_offer_pet, v_want_rarity
    from public.trade_offers
    where id = p_offer_id;

  if v_offer_user is null then raise exception 'Offer not found.'; end if;
  if v_offer_user = v_user then raise exception 'You cannot accept your own offer.'; end if;

  -- Lock both pets in a fixed id order (deadlock-free regardless of which
  -- user calls this concurrently for the same two pets), then re-verify
  -- LIVE ownership — never trust the offer row alone, since ownership can
  -- have changed between offer creation and this moment.
  perform 1 from public.user_pets
    where id in (v_offer_pet, p_offering_pet_id)
    order by id
    for update;

  if not exists (select 1 from public.user_pets where id = v_offer_pet and user_id = v_offer_user) then
    raise exception 'That offer is no longer valid — the offered pet has moved.';
  end if;
  if not exists (select 1 from public.user_pets where id = p_offering_pet_id and user_id = v_user) then
    raise exception 'You do not own that pet.';
  end if;

  if v_want_rarity is not null then
    select rarity into v_offering_rarity from public.user_pets where id = p_offering_pet_id;
    if v_offering_rarity is distinct from v_want_rarity then
      raise exception 'That pet does not match what this offer wants.';
    end if;
  end if;

  -- Atomic compare-and-swap claim on the offer itself — this WHERE clause
  -- is what makes a concurrent double-accept fail cleanly for the loser.
  update public.trade_offers
    set status = 'accepted', accepted_by_user_id = v_user, accepted_pet_id = p_offering_pet_id
    where id = p_offer_id and status = 'open';
  if not found then
    raise exception 'Offer no longer available.';
  end if;

  -- The actual swap.
  update public.user_pets set user_id = v_user where id = v_offer_pet;
  update public.user_pets set user_id = v_offer_user where id = p_offering_pet_id;

  -- A traded-away pet can't stay anyone's active pet.
  update public.profiles set active_pet_id = null where id = v_offer_user and active_pet_id = v_offer_pet;
  update public.profiles set active_pet_id = null where id = v_user and active_pet_id = p_offering_pet_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- set_active_pet(pet) — one statement; the profiles.active_pet_id FK design
-- (not a boolean on user_pets) is what makes this race-free with no locking.
-- ----------------------------------------------------------------------------
create or replace function public.set_active_pet(p_pet_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.profiles
    set active_pet_id = p_pet_id
    where id = auth.uid()
      and exists (select 1 from public.user_pets where id = p_pet_id and user_id = auth.uid());
  if not found then
    raise exception 'You do not own that pet.';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- hatch_egg(egg) — claims the egg first (delete ... returning), so a
-- double-tap's second call finds nothing and fails cleanly. Species is
-- picked uniformly at random among that rarity tier's species, server-side
-- only — never client-passed, so the roll can't be predicted or spoofed.
-- Tier -> species mirrors lib/petSystem/rarity.ts exactly; keep both in sync
-- if the roster ever changes.
-- ----------------------------------------------------------------------------
create or replace function public.hatch_egg(p_egg_id uuid)
returns public.user_pets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user   uuid := auth.uid();
  v_tier   text;
  v_species text;
  v_default_name text;
  v_pet    public.user_pets;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  delete from public.user_eggs
    where id = p_egg_id and user_id = v_user
    returning rarity_tier into v_tier;
  if v_tier is null then
    raise exception 'Egg not found or already hatched.';
  end if;

  v_species := case v_tier
    when 'common'     then (array['cat', 'dog'])[floor(random() * 2 + 1)]
    when 'uncommon'   then (array['rabbit', 'frog'])[floor(random() * 2 + 1)]
    when 'rare'       then (array['owl', 'penguin'])[floor(random() * 2 + 1)]
    when 'ultra_rare' then 'fox'
    when 'legendary'  then 'panda'
    else null
  end;
  if v_species is null then
    raise exception 'Unknown egg rarity tier: %', v_tier;
  end if;

  v_default_name := case v_species
    when 'panda'   then 'Bao'
    when 'fox'     then 'Kiko'
    when 'owl'     then 'Zuri'
    when 'cat'     then 'Miso'
    when 'dog'     then 'Biscuit'
    when 'rabbit'  then 'Pip'
    when 'penguin' then 'Waddles'
    when 'frog'    then 'Sprout'
  end;

  insert into public.user_pets (user_id, species_key, rarity, nickname)
  values (v_user, v_species, v_tier, v_default_name)
  returning * into v_pet;

  return v_pet;
end;
$$;

-- ----------------------------------------------------------------------------
-- buy_egg(tier) — spends Petals via the exact same internal path
-- purchase_item_petals_catalog uses (spend_petals), then grants an egg.
-- Prices hardcoded here, not client-passed — same "server is the source of
-- truth for price" posture as every other catalog RPC in this schema.
-- ----------------------------------------------------------------------------
create or replace function public.buy_egg(p_tier text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_cost int;
  v_id   uuid;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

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

  perform public.spend_petals(v_cost, 'buy_egg_' || p_tier);

  insert into public.user_eggs (user_id, rarity_tier, source)
  values (v_user, p_tier, 'petals_purchase')
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.create_trade_offer(uuid, text) from public;
grant  execute on function public.create_trade_offer(uuid, text) to authenticated;
revoke execute on function public.cancel_trade_offer(uuid) from public;
grant  execute on function public.cancel_trade_offer(uuid) to authenticated;
revoke execute on function public.accept_trade_offer(uuid, uuid) from public;
grant  execute on function public.accept_trade_offer(uuid, uuid) to authenticated;
revoke execute on function public.set_active_pet(uuid) from public;
grant  execute on function public.set_active_pet(uuid) to authenticated;
revoke execute on function public.hatch_egg(uuid) from public;
grant  execute on function public.hatch_egg(uuid) to authenticated;
revoke execute on function public.buy_egg(text) from public;
grant  execute on function public.buy_egg(text) to authenticated;

-- ----------------------------------------------------------------------------
-- Growth: extend award_xp() (the single function every XP-earning action in
-- the app ultimately calls — award_xp_for_reason, complete_challenge, and
-- claim_reflection_streak all funnel through here) to also grow the
-- caller's active pet. Re-declared in full from migration 0049's version
-- (this schema's convention for evolving a function — see that file's own
-- header) with one addition: bump care_points on active_pet_id and advance
-- growth_stage every 50 points, capped at stage 4 (Full Grown).
-- ----------------------------------------------------------------------------
create or replace function public.award_xp(p_delta int, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_new  int;
  v_earned_today int;
  v_room int;
  v_actual int;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
  v_active_pet uuid;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_delta <= 0 then raise exception 'award_xp expects a positive delta.'; end if;

  -- Locks this user's row for the rest of the transaction, serializing
  -- concurrent award_xp() calls so the xp_ledger sum below can't be computed
  -- twice against the same pre-cap state.
  select xp, active_pet_id into v_new, v_active_pet from public.profiles where id = v_user for update;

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

    if v_active_pet is not null then
      update public.user_pets
        set care_points = care_points + v_actual,
            growth_stage = least(4, (care_points + v_actual) / 50)
        where id = v_active_pet and user_id = v_user;
    end if;
  end if;

  return v_new;
end;
$$;
