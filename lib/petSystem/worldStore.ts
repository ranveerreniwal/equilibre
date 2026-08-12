// ============================================================================
// lib/petSystem/worldStore.ts — client wrappers for the pet-worlds system's
// server state (supabase/migrations/0077_pet_worlds_foundation.sql). Mirrors
// petStore.ts's style exactly: every mutation returns a typed {ok,error}
// result instead of throwing.
// ============================================================================

import { supabase } from '../supabase';
import { ActionResult } from '../actions';
import { track } from '../analytics';
import { SpeciesId } from './registry';
import { RarityTier } from './rarity';

export type UnlockKind = 'free' | 'petals' | 'streak';

export interface PetWorld {
  key: string;
  name: string;
  description: string;
  sort_order: number;
  unlock_kind: UnlockKind;
  unlock_cost: number | null;
  unlock_streak_days: number | null;
  theme_accent: string;
}

export interface PetSpeciesRow {
  species_key: SpeciesId;
  world_key: string;
  rarity_tier: RarityTier;
  default_name: string;
  emoji: string;
  sort_order: number;
  is_built: boolean;
}

export async function listWorlds(): Promise<ActionResult<PetWorld[]>> {
  const { data, error } = await supabase
    .from('pet_worlds')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []) as PetWorld[] };
}

export async function listSpecies(): Promise<ActionResult<PetSpeciesRow[]>> {
  const { data, error } = await supabase
    .from('pet_species')
    .select('*')
    .eq('is_built', true)
    .order('sort_order', { ascending: true });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []) as PetSpeciesRow[] };
}

export async function listMyUnlockedWorlds(): Promise<ActionResult<string[]>> {
  const { data, error } = await supabase.from('user_unlocked_worlds').select('world_key');
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).map((r) => r.world_key as string) };
}

export async function unlockWorld(worldKey: string): Promise<ActionResult> {
  const { error } = await supabase.rpc('unlock_world', { p_world_key: worldKey });
  if (error) {
    if (error.message.includes('INSUFFICIENT_PETALS')) return { ok: false, error: "You don't have enough Petals for that yet." };
    return { ok: false, error: error.message };
  }
  track('world_unlocked', { worldKey });
  return { ok: true, data: undefined };
}
