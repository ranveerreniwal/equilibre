// ============================================================================
// lib/petSystem/rarity.ts — rarity-tier display constants (labels, glow
// colors, hatch odds). Which species belongs to which tier, per world, now
// lives server-side in the pet_species table (migration 0077 onward) and is
// read via lib/petSystem/worldStore.ts's listSpecies() — not duplicated here
// as a second, world-agnostic copy. A species<->tier constant used to live
// in this file (RARITY_SPECIES/rarityForSpecies, removed 2026-08-12) back
// when hatch_egg() rolled species from a hardcoded SQL `case` statement
// that this file's copy had to stay hand-synced with; that mechanism no
// longer exists, and grepping the repo found zero consumers left once
// app/tabs/pets.tsx moved its "which species can drop" display over to the
// real per-world server data.
// ============================================================================

export type RarityTier = 'common' | 'uncommon' | 'rare' | 'ultra_rare' | 'legendary';

export const RARITY_LABEL: Record<RarityTier, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  ultra_rare: 'Ultra-Rare',
  legendary: 'Legendary',
};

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
