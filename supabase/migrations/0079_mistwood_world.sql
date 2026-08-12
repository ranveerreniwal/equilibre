-- ============================================================================
-- Équilibre migration 0079: Mistwood — the second new pet world.
-- ----------------------------------------------------------------------------
-- Phase 3 of the pets-worlds build (plan: pets-worlds.md, section 5/6). Same
-- shape as 0078's Coral Cove: one pet_worlds row + three pet_species rows,
-- all is_built=true since all three species (Hedgehog.tsx, Moth.tsx,
-- Raccoon.tsx) are built in this same pass.
--
-- Depends on migration 0077 already being applied (pet_worlds/pet_species
-- tables must exist first).
-- ============================================================================

insert into public.pet_worlds (key, name, description, sort_order, unlock_kind, unlock_cost, theme_accent)
values ('mistwood', 'Mistwood', 'A nocturnal misty forest, unlocked once.', 2, 'petals', 600, '#7C6BAE')
on conflict (key) do nothing;

insert into public.pet_species (species_key, world_key, rarity_tier, default_name, emoji, sort_order, is_built) values
  ('mistwood_hedgehog', 'mistwood', 'common',    'Thistle', '🦔', 0, true),
  ('mistwood_moth',     'mistwood', 'rare',      'Luna',    '🦋', 1, true),
  ('mistwood_raccoon',  'mistwood', 'legendary', 'Bandit',  '🦝', 2, true)
on conflict (species_key) do nothing;
