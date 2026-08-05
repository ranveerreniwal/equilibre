-- ============================================================================
-- Équilibre migration 0064: Shiny pet variant.
-- ----------------------------------------------------------------------------
-- A rare (1-in-16) alternate-look flag rolled at hatch time, server-side only
-- — same "never client-passed" posture as species itself (0057). No new
-- species art needed: the shiny look is a client-side prismatic aura overlay
-- (lib/petSystem/ShinyAura.tsx) behind the existing SVG, same pattern as
-- Neon's glow (0058's NeonGlow.tsx). Adds real, meaningfully rare collectible
-- variety (16 distinct looks: 8 species x shiny/not) on top of art that
-- already exists.
--
-- `returns public.user_pets` in both functions below is the table's row
-- type, not a hand-declared column list — it picks up is_shiny automatically,
-- so CREATE OR REPLACE is safe here (unlike 0062's personal_records(), which
-- needed a DROP because its return columns were declared by hand).
-- ============================================================================

alter table public.user_pets
  add column if not exists is_shiny boolean not null default false;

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
  v_is_shiny boolean;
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

-- Combining carries shininess forward if ANY of the 4 sacrificed pets were
-- shiny — a shiny-into-Neon/Mega-Neon result is a deliberate extra-rare
-- flex, not an accident of averaging.
create or replace function public.combine_neon(p_species_key text, p_neon_level int)
returns public.user_pets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user     uuid := auth.uid();
  v_ids      uuid[];
  v_nickname text;
  v_rarity   text;
  v_any_shiny boolean;
  v_new      public.user_pets;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_neon_level not in (0, 1) then raise exception 'Cannot combine beyond Mega-Neon.'; end if;

  select array_agg(id), min(nickname), min(rarity), bool_or(is_shiny)
    into v_ids, v_nickname, v_rarity, v_any_shiny
  from (
    select id, nickname, rarity, is_shiny
    from public.user_pets
    where user_id = v_user and species_key = p_species_key and neon_level = p_neon_level and growth_stage = 4
    order by acquired_at asc
    limit 4
    for update
  ) sub;

  if v_ids is null or array_length(v_ids, 1) < 4 then
    raise exception 'You need 4 Full Grown pets of that species and tier to combine.';
  end if;

  delete from public.user_pets where id = any(v_ids);

  insert into public.user_pets (user_id, species_key, rarity, nickname, growth_stage, care_points, neon_level, is_shiny)
  values (v_user, p_species_key, v_rarity, v_nickname, 4, 200, p_neon_level + 1, coalesce(v_any_shiny, false))
  returning * into v_new;

  return v_new;
end;
$$;

revoke execute on function public.combine_neon(text, int) from public;
grant  execute on function public.combine_neon(text, int) to authenticated;
