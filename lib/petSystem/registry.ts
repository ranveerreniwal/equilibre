// ============================================================================
// lib/petSystem/registry.ts — species-key -> component lookup.
// ----------------------------------------------------------------------------
// Order and default names come straight from ORIGINAL.html's PET_OPTIONS
// array (panda/fox/owl/cat/dog/rabbit/penguin/frog with Bao/Kiko/Zuri/Miso/
// Biscuit/Pip/Waddles/Sprout) — not invented here. PET_REGISTRY only lists
// species that actually have a built component.
//
// SPECIES_ORDER/SPECIES_INFO/isSpeciesBuilt below are NOT consumed by any
// species-picker UI — there isn't one; species is always rolled server-side
// by hatch_egg() (supabase/migrations/0057_pet_system.sql onward), never
// chosen by the user. A prior version of this comment claimed study.tsx had
// a picker reading these; grepped the whole repo (2026-08-12), confirmed
// false — these three exports have zero consumers outside this file. Kept
// around as the canonical species list/display metadata (still read by
// pets.tsx et al. for name/emoji), just not for the reason this comment used
// to say. World/rarity/hatchability metadata now lives server-side in the
// pet_worlds/pet_species tables (migration 0077) rather than being
// hand-synced into a second copy here — see lib/petSystem/worldStore.ts.
// ============================================================================

import { lazy, ForwardRefExoticComponent, RefAttributes, LazyExoticComponent } from 'react';
import { PetHandle } from './motion';
import { PetMood } from './moodEngine';

export type PetComponent = ForwardRefExoticComponent<
  { mood: PetMood; sad?: boolean; size?: number } & RefAttributes<PetHandle>
>;

export const SPECIES_ORDER = [
  'panda', 'fox', 'owl', 'cat', 'dog', 'rabbit', 'penguin', 'frog',
  // Coral Cove (migration 0078) — pets-worlds.md Phase 2.
  'coral_axolotl', 'coral_seahorse', 'coral_crab',
  // Mistwood (migration 0079) — pets-worlds.md Phase 3.
  'mistwood_hedgehog', 'mistwood_moth', 'mistwood_raccoon',
] as const;
export type SpeciesId = (typeof SPECIES_ORDER)[number];

export const SPECIES_INFO: Record<SpeciesId, { name: string; emoji: string }> = {
  panda: { name: 'Bao', emoji: '🐼' },
  fox: { name: 'Kiko', emoji: '🦊' },
  owl: { name: 'Zuri', emoji: '🦉' },
  cat: { name: 'Miso', emoji: '🐱' },
  dog: { name: 'Biscuit', emoji: '🐶' },
  rabbit: { name: 'Pip', emoji: '🐰' },
  penguin: { name: 'Waddles', emoji: '🐧' },
  frog: { name: 'Sprout', emoji: '🐸' },
  coral_axolotl: { name: 'Marina', emoji: '🦎' },
  coral_seahorse: { name: 'Reef', emoji: '🐠' },
  coral_crab: { name: 'Pincho', emoji: '🦀' },
  mistwood_hedgehog: { name: 'Thistle', emoji: '🦔' },
  mistwood_moth: { name: 'Luna', emoji: '🦋' },
  mistwood_raccoon: { name: 'Bandit', emoji: '🦝' },
};

// Only species with a real built component belong here — this is what
// makes an entry selectable rather than shown-but-locked.
//
// Each is lazy — every species' component is a full SVG + Reanimated trick
// engine (1,400+ lines combined across all 8), but only the one active
// species ever renders at a time. Statically importing all 8 (the previous
// approach) meant Study paid to parse and evaluate every animal's code just
// to show the one the user actually picked. React.lazy defers each one
// until its species is actually selected; callers must wrap <PetComponent>
// in <Suspense>.
export const PET_REGISTRY: Partial<Record<SpeciesId, LazyExoticComponent<PetComponent>>> = {
  fox: lazy(() => import('./Fox').then((m) => ({ default: m.Fox as unknown as PetComponent }))),
  panda: lazy(() => import('./Panda').then((m) => ({ default: m.Panda as unknown as PetComponent }))),
  owl: lazy(() => import('./Owl').then((m) => ({ default: m.Owl as unknown as PetComponent }))),
  cat: lazy(() => import('./Cat').then((m) => ({ default: m.Cat as unknown as PetComponent }))),
  dog: lazy(() => import('./Dog').then((m) => ({ default: m.Dog as unknown as PetComponent }))),
  rabbit: lazy(() => import('./Rabbit').then((m) => ({ default: m.Rabbit as unknown as PetComponent }))),
  penguin: lazy(() => import('./Penguin').then((m) => ({ default: m.Penguin as unknown as PetComponent }))),
  frog: lazy(() => import('./Frog').then((m) => ({ default: m.Frog as unknown as PetComponent }))),
  coral_axolotl: lazy(() => import('./Axolotl').then((m) => ({ default: m.Axolotl as unknown as PetComponent }))),
  coral_seahorse: lazy(() => import('./Seahorse').then((m) => ({ default: m.Seahorse as unknown as PetComponent }))),
  coral_crab: lazy(() => import('./Crab').then((m) => ({ default: m.Crab as unknown as PetComponent }))),
  mistwood_hedgehog: lazy(() => import('./Hedgehog').then((m) => ({ default: m.Hedgehog as unknown as PetComponent }))),
  mistwood_moth: lazy(() => import('./Moth').then((m) => ({ default: m.Moth as unknown as PetComponent }))),
  mistwood_raccoon: lazy(() => import('./Raccoon').then((m) => ({ default: m.Raccoon as unknown as PetComponent }))),
};

export function isSpeciesBuilt(id: string): id is SpeciesId {
  return id in PET_REGISTRY;
}
