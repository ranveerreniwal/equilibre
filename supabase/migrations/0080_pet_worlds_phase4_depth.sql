-- ============================================================================
-- Équilibre migration 0080: pets-worlds Phase 4 — trade species filter +
-- world-completion badges.
-- ----------------------------------------------------------------------------
-- Depends on migrations 0077-0079 (pet_worlds/pet_species tables, Coral
-- Cove, Mistwood) already being applied.
--
-- Part 1: trade_offers gains want_species, so an offer can ask for a
-- specific species (e.g. "want a Coral Crab") rather than only rarity —
-- species now carries real meaning across multiple worlds per tier, so
-- "any Legendary" no longer distinguishes Bao from Pincho.
--
-- Part 2: two new badges (meadowComplete/coralCoveComplete — "own every
-- built species in a world"), following the exact same pattern as the
-- existing legendaryhatcher/neonmaker/trader/shinyhunter badges (0058-0064)
-- and their server-side verification in record_badge_earned() (0073).
-- IMPORTANT: adding a badge key to lib/badges.ts's BADGES array without
-- ALSO adding its verification case here would silently reopen exactly the
-- gap 0073 closed — record_badge_earned() only rejects when
-- v_condition_met is explicitly false; an unlisted key falls through to
-- `else null`, which is treated as "no server opinion" and passes.
-- ============================================================================

alter table public.trade_offers add column if not exists want_species text references public.pet_species(species_key);

-- create_trade_offer gains a third parameter — a real signature change, same
-- caveat as buy_egg in 0077: CREATE OR REPLACE with a different signature
-- ADDS an overload rather than replacing the old (uuid, text) one. Drop it
-- explicitly so there's exactly one live version.
drop function if exists public.create_trade_offer(uuid, text);

create or replace function public.create_trade_offer(p_pet_id uuid, p_want_rarity text default null, p_want_species text default null)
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

  insert into public.trade_offers (offer_user_id, offer_pet_id, want_rarity, want_species)
  values (v_user, p_pet_id, p_want_rarity, p_want_species)
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.create_trade_offer(uuid, text, text) from public;
grant  execute on function public.create_trade_offer(uuid, text, text) to authenticated;

create or replace function public.accept_trade_offer(p_offer_id uuid, p_offering_pet_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user            uuid := auth.uid();
  v_offer_user      uuid;
  v_offer_pet       uuid;
  v_want_rarity     text;
  v_want_species    text;
  v_offering_rarity text;
  v_offering_species text;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select offer_user_id, offer_pet_id, want_rarity, want_species
    into v_offer_user, v_offer_pet, v_want_rarity, v_want_species
    from public.trade_offers
    where id = p_offer_id;

  if v_offer_user is null then raise exception 'Offer not found.'; end if;
  if v_offer_user = v_user then raise exception 'You cannot accept your own offer.'; end if;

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

  -- want_species is the more specific ask when set — matches exactly on
  -- species, independent of rarity (a want_species offer never also sets
  -- want_rarity from the client, but this stays correct even if it did).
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

-- ----------------------------------------------------------------------------
-- record_badge_earned: add server-side verification for the two new
-- world-completion badges. Same body as 0073, only the `case` gains two
-- branches — CREATE OR REPLACE is safe (same signature).
-- ----------------------------------------------------------------------------
create or replace function public.record_badge_earned(p_badge_key text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := auth.uid();
  v_xp    int;
  v_streak int;
  v_condition_met boolean;
begin
  if v_user is null then
    raise exception 'Not authenticated.';
  end if;

  select xp, streak into v_xp, v_streak from public.profiles where id = v_user;

  v_condition_met := case p_badge_key
    when 'firstcheckin'   then v_streak >= 1
    when 'streak7'        then v_streak >= 7
    when 'streak30'       then v_streak >= 30
    when 'streak100'      then v_streak >= 100
    when 'streak365'      then v_streak >= 365
    when 'journalkeeper'  then (select count(*) from public.journal_entries where user_id = v_user) >= 5
    when 'reflective'     then (select count(*) from public.journal_entries where user_id = v_user) >= 15
    when 'kindsoul'       then (select count(*) from public.posts where author_id = v_user) >= 1
    when 'supporter'      then (select count(*) from public.posts where author_id = v_user) >= 10
    when 'centurion'      then public.level_for_xp(v_xp) >= 5
    when 'collector'      then v_xp >= 2000
    when 'legendaryhatcher' then (select count(*) from public.user_pets where user_id = v_user and rarity = 'legendary') >= 1
    when 'neonmaker'      then (select count(*) from public.user_pets where user_id = v_user and neon_level >= 1) >= 1
    when 'shinyhunter'    then (select count(*) from public.user_pets where user_id = v_user and is_shiny = true) >= 1
    when 'trader'         then (
      select count(*) from public.trade_offers
      where status = 'accepted' and (offer_user_id = v_user or accepted_by_user_id = v_user)
    ) >= 1
    -- World-completion badges: own at least one pet of every is_built
    -- species in the named world. not exists(...not exists...) reads as
    -- "no built species in this world is missing from my collection."
    when 'meadowComplete' then not exists (
      select 1 from public.pet_species ps
      where ps.world_key = 'meadow' and ps.is_built
      and not exists (select 1 from public.user_pets up where up.user_id = v_user and up.species_key = ps.species_key)
    )
    when 'coralCoveComplete' then not exists (
      select 1 from public.pet_species ps
      where ps.world_key = 'coral_cove' and ps.is_built
      and not exists (select 1 from public.user_pets up where up.user_id = v_user and up.species_key = ps.species_key)
    )
    when 'mistwoodComplete' then not exists (
      select 1 from public.pet_species ps
      where ps.world_key = 'mistwood' and ps.is_built
      and not exists (select 1 from public.user_pets up where up.user_id = v_user and up.species_key = ps.species_key)
    )
    else null
  end;

  if v_condition_met is false then
    raise exception 'Badge condition not met for %.', p_badge_key;
  end if;

  insert into public.user_badges (user_id, badge_key)
  values (v_user, p_badge_key)
  on conflict (user_id, badge_key) do nothing;
end;
$$;

revoke execute on function public.record_badge_earned(text) from public;
grant  execute on function public.record_badge_earned(text) to authenticated;
