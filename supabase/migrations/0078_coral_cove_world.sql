-- ============================================================================
-- Équilibre migration 0078: Coral Cove — the first new pet world.
-- ----------------------------------------------------------------------------
-- Phase 2 of the pets-worlds build (plan: pets-worlds.md, section 5). Adds
-- one pet_worlds row and three pet_species rows on top of the foundation
-- migration 0077 — this is the entire payoff of that migration's schema
-- work: a new world is a data migration, not a hatch_egg()/buy_egg()
-- rewrite. All three species (Axolotl.tsx, Seahorse.tsx, Crab.tsx) are
-- built in the same pass as this migration, so they're inserted directly as
-- is_built=true — no need for the incremental is_built=false-then-flip
-- rollout pets-worlds.md describes for a slower multi-session world.
--
-- Depends on migration 0077 already being applied (pet_worlds/pet_species
-- tables must exist first).
-- ============================================================================

insert into public.pet_worlds (key, name, description, sort_order, unlock_kind, unlock_cost, theme_accent)
values ('coral_cove', 'Coral Cove', 'A reef and tidepool world, unlocked once.', 1, 'petals', 600, '#2FB8C4')
on conflict (key) do nothing;

insert into public.pet_species (species_key, world_key, rarity_tier, default_name, emoji, sort_order, is_built) values
  ('coral_axolotl',  'coral_cove', 'common',    'Marina', '🦎', 0, true),
  ('coral_seahorse', 'coral_cove', 'rare',      'Reef',   '🐠', 1, true),
  ('coral_crab',     'coral_cove', 'legendary', 'Pincho', '🦀', 2, true)
on conflict (species_key) do nothing;
