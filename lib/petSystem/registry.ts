// ============================================================================
// lib/petSystem/registry.ts — the pet species picker's source of truth.
// ----------------------------------------------------------------------------
// Order and default names come straight from ORIGINAL.html's PET_OPTIONS
// array (panda/fox/owl/cat/dog/rabbit/penguin/frog with Bao/Kiko/Zuri/Miso/
// Biscuit/Pip/Waddles/Sprout) — not invented here. PET_REGISTRY only lists
// species that actually have a built component; the picker in study.tsx
// shows every SPECIES_ORDER entry but locks the ones missing from the
// registry, so adding a new animal is just adding one entry here.
// ============================================================================

import { PetHandle } from './motion';
import { Fox } from './Fox';
import { Panda } from './Panda';
import { Owl } from './Owl';
import { Cat } from './Cat';
import { Dog } from './Dog';
import { Rabbit } from './Rabbit';
import { Penguin } from './Penguin';
import { Frog } from './Frog';
import { PetMood } from './moodEngine';
import { ForwardRefExoticComponent, RefAttributes } from 'react';

export type PetComponent = ForwardRefExoticComponent<
  { mood: PetMood; sad?: boolean; size?: number } & RefAttributes<PetHandle>
>;

export const SPECIES_ORDER = ['panda', 'fox', 'owl', 'cat', 'dog', 'rabbit', 'penguin', 'frog'] as const;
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
};

// Only species with a real built component belong here — this is what
// makes an entry selectable rather than shown-but-locked.
export const PET_REGISTRY: Partial<Record<SpeciesId, PetComponent>> = {
  fox: Fox as unknown as PetComponent,
  panda: Panda as unknown as PetComponent,
  owl: Owl as unknown as PetComponent,
  cat: Cat as unknown as PetComponent,
  dog: Dog as unknown as PetComponent,
  rabbit: Rabbit as unknown as PetComponent,
  penguin: Penguin as unknown as PetComponent,
  frog: Frog as unknown as PetComponent,
};

export function isSpeciesBuilt(id: string): id is SpeciesId {
  return id in PET_REGISTRY;
}
