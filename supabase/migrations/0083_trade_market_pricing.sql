-- ============================================================================
-- Équilibre migration 0083: Petals-priced trade listings + a real,
-- data-driven suggested price ("market arbitrage" mechanics).
-- ----------------------------------------------------------------------------
-- Trade offers have always been pure barter (pet-for-pet/rarity/species,
-- no currency). This adds a second, optional mode: ask_petals lets a
-- listing be accepted by PAYING Petals instead of offering a pet back --
-- a real peer-to-peer marketplace, not just a swap board. The two modes
-- are mutually exclusive per offer (enforced below): a barter offer still
-- has ask_petals null and works exactly as before; a Petals listing sets
-- ask_petals and leaves want_rarity/want_species null (nothing to match
-- against — any accepter can pay the asking price).
--
-- Petals moving peer-to-peer (not just earned from activity or spent into
-- the sink) is new for this schema, so it gets its own ledger-logged
-- function (transfer below) rather than reusing spend_petals, which is
-- overdraft-protected against the SPENDER's balance but has no concept of
-- crediting a second user. Both sides are locked (FOR UPDATE) and both
-- sides get a petals_ledger row, same audit posture as every other Petals
-- movement in this schema. This is a closed-loop transfer (total Petals
-- in the economy is unchanged, it only redistributes between two real
-- players who both already earned what they're trading with) -- not a
-- fresh mint, so it doesn't touch the anti-farming XP/Petals earn cap.
--
-- Pricing itself is a real, transparent formula against live marketplace
-- state (not a fabricated or client-supplied number): a species' base
-- price (same tier scale buy_egg already uses) adjusted by the ratio of
-- how many open offers currently WANT that species vs. how many pets of
-- that species currently exist across all players -- genuine scarcity,
-- not a random or AI-guessed price. Sellers still choose their own
-- ask_petals; this is a suggestion the client can surface, never
-- server-enforced (nothing stops someone from asking more or less than
-- the suggestion, same as any real marketplace).
-- ============================================================================

alter table public.trade_offers add column if not exists ask_petals int check (ask_petals is null or ask_petals > 0);
-- A Petals ask and a barter ask (want_rarity/want_species) never coexist on
-- the same listing. Defense-in-depth: the RPCs below already enforce this
-- on write, but a raw insert bypassing them (there shouldn't be one -- no
-- insert policy exists on this table) would still be caught here.
alter table public.trade_offers add constraint trade_offers_one_ask_mode check (
  ask_petals is null or (want_rarity is null and want_species is null)
);

-- Same base-price scale buy_egg (0077) already uses per tier -- kept as its
-- own small lookup rather than a join, since it's 5 fixed values, same
-- reasoning buy_egg's own comment gives for not making egg tier pricing a
-- per-species table.
create or replace function public._tier_base_price(p_tier text)
returns int
language sql
immutable
as $$
  select case p_tier
    when 'common'     then 50
    when 'uncommon'   then 90
    when 'rare'       then 150
    when 'ultra_rare' then 250
    when 'legendary'  then 400
    else null
  end;
$$;

-- Real, live-computed suggestion -- never a stored/cached number, so it's
-- always current. demand = open offers currently wanting this species;
-- supply = pets of this species that exist right now. More demand per
-- unit of supply pushes the suggestion up; more supply per unit of demand
-- pushes it down. Clamped to 0.5x-3x the tier base so a momentary spike
-- (e.g. a single want-offer for a species nobody owns yet) can't suggest
-- something absurd.
create or replace function public.suggested_trade_price(p_species_key text)
returns int
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tier   text;
  v_base   int;
  v_demand int;
  v_supply int;
  v_ratio  numeric;
begin
  select rarity_tier into v_tier from public.pet_species where species_key = p_species_key;
  if v_tier is null then raise exception 'Unknown species: %', p_species_key; end if;
  v_base := public._tier_base_price(v_tier);

  select count(*) into v_demand from public.trade_offers
    where status = 'open' and want_species = p_species_key;
  select count(*) into v_supply from public.user_pets
    where species_key = p_species_key;

  v_ratio := (v_demand + 1)::numeric / (v_supply + 1)::numeric;
  return greatest(round(v_base * 0.5), least(round(v_base * 3), round(v_base * v_ratio)));
end;
$$;

revoke execute on function public.suggested_trade_price(text) from public;
grant  execute on function public.suggested_trade_price(text) to authenticated;

-- create_trade_offer gains ask_petals -- another real signature change,
-- same drop-then-recreate caveat every prior one of these has had.
drop function if exists public.create_trade_offer(uuid, text, text);

create or replace function public.create_trade_offer(
  p_pet_id uuid, p_want_rarity text default null, p_want_species text default null, p_ask_petals int default null
)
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
  if p_want_species is not null and not exists (select 1 from public.pet_species where species_key = p_want_species) then
    raise exception 'Unknown species: %', p_want_species;
  end if;
  if p_ask_petals is not null and (p_want_rarity is not null or p_want_species is not null) then
    raise exception 'A listing asks for Petals or a pet, not both.';
  end if;
  if p_ask_petals is not null and p_ask_petals <= 0 then
    raise exception 'Asking price must be positive.';
  end if;

  insert into public.trade_offers (offer_user_id, offer_pet_id, want_rarity, want_species, ask_petals)
  values (v_user, p_pet_id, p_want_rarity, p_want_species, p_ask_petals)
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.create_trade_offer(uuid, text, text, int) from public;
grant  execute on function public.create_trade_offer(uuid, text, text, int) to authenticated;

-- accept_trade_offer: p_offering_pet_id becomes optional -- null is only
-- valid against a Petals-priced listing (pay instead of offering a pet).
drop function if exists public.accept_trade_offer(uuid, uuid);

create or replace function public.accept_trade_offer(p_offer_id uuid, p_offering_pet_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user             uuid := auth.uid();
  v_offer_user       uuid;
  v_offer_pet        uuid;
  v_want_rarity      text;
  v_want_species     text;
  v_ask_petals       int;
  v_offering_rarity  text;
  v_offering_species text;
  v_buyer_bal        int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select offer_user_id, offer_pet_id, want_rarity, want_species, ask_petals
    into v_offer_user, v_offer_pet, v_want_rarity, v_want_species, v_ask_petals
    from public.trade_offers
    where id = p_offer_id;

  if v_offer_user is null then raise exception 'Offer not found.'; end if;
  if v_offer_user = v_user then raise exception 'You cannot accept your own offer.'; end if;

  if v_ask_petals is not null then
    -- Petals path: no pet required from the buyer. Lock both profile rows
    -- in a fixed order (by id) so two simultaneous trades touching the
    -- same two accounts can never deadlock against each other.
    if p_offering_pet_id is not null then
      raise exception 'This listing wants Petals, not a pet.';
    end if;
    perform 1 from public.profiles where id in (v_user, v_offer_user) order by id for update;

    select petals into v_buyer_bal from public.profiles where id = v_user;
    if v_buyer_bal < v_ask_petals then
      raise exception 'INSUFFICIENT_PETALS: balance % < cost %', v_buyer_bal, v_ask_petals
        using errcode = 'P0001';
    end if;

    if not exists (select 1 from public.user_pets where id = v_offer_pet and user_id = v_offer_user) then
      raise exception 'That offer is no longer valid — the offered pet has moved.';
    end if;

    update public.trade_offers
      set status = 'accepted', accepted_by_user_id = v_user
      where id = p_offer_id and status = 'open';
    if not found then raise exception 'Offer no longer available.'; end if;

    insert into public.petals_ledger (user_id, delta, reason) values (v_user, -v_ask_petals, 'trade_purchase');
    insert into public.petals_ledger (user_id, delta, reason) values (v_offer_user, v_ask_petals, 'trade_sale');
    update public.profiles set petals = petals - v_ask_petals where id = v_user;
    update public.profiles set petals = petals + v_ask_petals where id = v_offer_user;

    update public.user_pets set user_id = v_user where id = v_offer_pet;
    update public.profiles set active_pet_id = null where id = v_offer_user and active_pet_id = v_offer_pet;
    return;
  end if;

  -- Barter path — unchanged from 0080.
  if p_offering_pet_id is null then raise exception 'Offer a pet to accept this trade.'; end if;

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

  select rarity, species_key into v_offering_rarity, v_offering_species
    from public.user_pets where id = p_offering_pet_id;

  if v_want_species is not null and v_offering_species is distinct from v_want_species then
    raise exception 'That pet does not match what this offer wants.';
  end if;
  if v_want_rarity is not null and v_offering_rarity is distinct from v_want_rarity then
    raise exception 'That pet does not match what this offer wants.';
  end if;

  update public.trade_offers
    set status = 'accepted', accepted_by_user_id = v_user, accepted_pet_id = p_offering_pet_id
    where id = p_offer_id and status = 'open';
  if not found then
    raise exception 'Offer no longer available.';
  end if;

  update public.user_pets set user_id = v_user where id = v_offer_pet;
  update public.user_pets set user_id = v_offer_user where id = p_offering_pet_id;

  update public.profiles set active_pet_id = null where id = v_offer_user and active_pet_id = v_offer_pet;
  update public.profiles set active_pet_id = null where id = v_user and active_pet_id = p_offering_pet_id;
end;
$$;

revoke execute on function public.accept_trade_offer(uuid, uuid) from public;
grant  execute on function public.accept_trade_offer(uuid, uuid) to authenticated;
