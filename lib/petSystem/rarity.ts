// ============================================================================
// lib/petSystem/rarity.ts — which of the 8 existing species falls in which
// rarity tier. Kept as a plain shared constant so the client's display
// (badges, hatch odds shown to the user) and the server's actual hatch_egg
// roll (supabase/migrations/0057_pet_system.sql) never disagree — if you
// relabel a tier here, update that migration's `case` statement to match.
// ============================================================================

import { SpeciesId } from './registry';

export type RarityTier = 'common' | 'uncommon' | 'rare' | 'ultra_rare' | 'legendary';

export const RARITY_LABEL: Record<RarityTier, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  ultra_rare: 'Ultra-Rare',
  legendary: 'Legendary',
};

// Tunable — species assignment can change without touching anything else,
// as long as the migration's hatch_egg case statement is updated to match.
export const RARITY_SPECIES: Record<RarityTier, SpeciesId[]> = {
  common: ['cat', 'dog'],
  uncommon: ['rabbit', 'frog'],
  rare: ['owl', 'penguin'],
  ultra_rare: ['fox'],
  legendary: ['panda'],
};

export function rarityForSpecies(species: SpeciesId): RarityTier {
  for (const tier of Object.keys(RARITY_SPECIES) as RarityTier[]) {
    if (RARITY_SPECIES[tier].includes(species)) return tier;
  }
  return 'common';
}

export const EGG_TIERS: { tier: RarityTier; cost: number }[] = [
  { tier: 'common', cost: 50 },
  { tier: 'uncommon', cost: 90 },
  { tier: 'rare', cost: 150 },
  { tier: 'ultra_rare', cost: 250 },
  { tier: 'legendary', cost: 400 },
];

export const GROWTH_STAGE_LABEL = ['Newborn', 'Junior', 'Teen', 'Post-Teen', 'Full Grown'];
export const CARE_POINTS_PER_STAGE = 50;

// Glow/burst tint per tier for the hatch reveal and rarity-bordered cards
// (lib/petSystem/HatchModal.tsx, app/tabs/pets.tsx) — escalates from a
// quiet grey (Common) to a hot gold (Legendary) so a rare hatch actually
// feels like a bigger moment, not just a different label.
export const RARITY_GLOW: Record<RarityTier, string> = {
  common: '#B9B9C4',
  uncommon: '#3FBF7F',
  rare: '#3B9EFF',
  ultra_rare: '#B15CFF',
  legendary: '#FFC24B',
};

// Particle count + haptic weight scale with rarity so a Legendary hatch
// reads as a genuinely bigger deal, not a re-skinned Common one.
export const RARITY_BURST_COUNT: Record<RarityTier, number> = {
  common: 14,
  uncommon: 22,
  rare: 32,
  ultra_rare: 46,
  legendary: 64,
};

// Neon prestige tiers (migration 0058's combine_neon) — index by
// UserPet.neon_level. 0 has no label/glow at all (a normal pet).
export const NEON_LABEL = ['', 'Neon', 'Mega-Neon'];
export const NEON_GLOW = ['', '#39E5FF', '#FF3DE0'];
export const PETS_NEEDED_TO_COMBINE = 4;

// Shiny variant (migration 0064's hatch_egg) — a 1-in-16 alternate look
// rolled server-side at hatch. Display-only label; the actual roll lives in
// the migration and must stay in sync with this if it ever changes.
export const SHINY_ODDS_LABEL = '1 in 16';
export const SHINY_PREFIX = '✨';
// Cycled through by lib/petSystem/ShinyAura.tsx's prismatic halo.
export const SHINY_RAINBOW = ['#FF6B9D', '#FFC24B', '#8CE99A', '#3FD1FF', '#B15CFF'];
