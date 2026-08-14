// ============================================================================
// lib/petSystem/petStore.ts — client wrappers for the Pets tab's server
// state (supabase/migrations/0057_pet_system.sql). Mirrors lib/actions.ts's
// style exactly: every mutation returns a typed {ok,error} result instead of
// throwing, so screens can show calm feedback.
// ============================================================================

import { supabase } from '../supabase';
import { ActionResult } from '../actions';
import { track } from '../analytics';
import { SpeciesId } from './registry';
import { RarityTier } from './rarity';

export interface UserPet {
  id: string;
  user_id: string;
  species_key: SpeciesId;
  rarity: RarityTier;
  nickname: string;
  growth_stage: number;
  care_points: number;
  neon_level: number; // 0 normal, 1 Neon, 2 Mega-Neon (migration 0058)
  is_shiny: boolean; // rare alternate-look variant (migration 0064)
  acquired_at: string;
}

export interface UserEgg {
  id: string;
  rarity_tier: RarityTier;
  source: 'streak_reward' | 'petals_purchase';
  world_key: string; // migration 0077 onward
  obtained_at: string;
}

export interface TradeOffer {
  id: string;
  offer_user_id: string;
  offer_pet_id: string;
  want_rarity: RarityTier | null;
  want_species: SpeciesId | null; // migration 0080 onward
  ask_petals: number | null; // migration 0083 onward — set means "pay Petals", never alongside want_rarity/want_species
  status: 'open' | 'accepted' | 'cancelled';
  created_at: string;
  // Joined in listTradeOffers for display — the offered pet's own details.
  offer_pet?: UserPet;
}

export async function listMyPets(): Promise<ActionResult<UserPet[]>> {
  const { data, error } = await supabase
    .from('user_pets')
    .select('*')
    .order('acquired_at', { ascending: false });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []) as UserPet[] };
}

export async function listMyEggs(): Promise<ActionResult<UserEgg[]>> {
  const { data, error } = await supabase
    .from('user_eggs')
    .select('id, rarity_tier, source, world_key, obtained_at')
    .order('obtained_at', { ascending: false });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []) as UserEgg[] };
}

export async function hatchEgg(eggId: string): Promise<ActionResult<UserPet>> {
  const { data, error } = await supabase.rpc('hatch_egg', { p_egg_id: eggId });
  if (error) return { ok: false, error: error.message };
  track('egg_hatched');
  return { ok: true, data: data as UserPet };
}

// Feed: spend Petals for a direct, fixed care_points boost — see migration
// 0069's header for why this is a Petals sink and not a new free-reward path.
export const FEED_COST = 15;
export const FEED_CARE = 15;

export async function feedPet(petId: string): Promise<ActionResult<UserPet>> {
  const { data, error } = await supabase.rpc('feed_pet', { p_pet_id: petId });
  if (error) {
    if (error.message.includes('INSUFFICIENT_PETALS')) return { ok: false, error: `You need ${FEED_COST} Petals to feed your pet.` };
    return { ok: false, error: error.message };
  }
  track('pet_fed');
  return { ok: true, data: data as UserPet };
}

// worldKey: which world's egg pool to buy from (supabase/migrations/0077
// onward — buy_egg's signature changed from (tier) to (world_key, tier), see
// that migration's header for why the old 1-arg version had to be dropped
// rather than replaced). Every existing call site passes 'meadow', the only
// world that exists until a later migration adds a second one.
export async function buyEgg(worldKey: string, tier: RarityTier): Promise<ActionResult> {
  const { error } = await supabase.rpc('buy_egg', { p_world_key: worldKey, p_tier: tier });
  if (error) {
    if (error.message.includes('INSUFFICIENT_PETALS')) return { ok: false, error: "You don't have enough Petals for that egg yet." };
    return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

export async function setActivePet(petId: string): Promise<ActionResult> {
  const { error } = await supabase.rpc('set_active_pet', { p_pet_id: petId });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function renamePet(petId: string, nickname: string): Promise<ActionResult> {
  const { error } = await supabase.from('user_pets').update({ nickname }).eq('id', petId);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

// Open offers from everyone (the bulletin board), plus your own non-open
// ones (RLS already scopes this — see trade_offers_select policy) — the
// offered pet's own row is joined in for display (species/rarity/nickname)
// since a bare offer_pet_id tells the UI nothing on its own.
export async function listTradeOffers(): Promise<ActionResult<TradeOffer[]>> {
  const { data, error } = await supabase
    .from('trade_offers')
    .select('*, offer_pet:user_pets!trade_offers_offer_pet_id_fkey(*)')
    .eq('status', 'open')
    .order('created_at', { ascending: false });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []) as unknown as TradeOffer[] };
}

// wantRarity/wantSpecies (barter) and askPetals (a real Petals-priced
// listing, migration 0083) are mutually exclusive — the UI only ever sets
// one mode, but the server (create_trade_offer) is the actual source of
// truth for that rule, this is just a thin wrapper either way.
export async function createTradeOffer(
  petId: string,
  wantRarity: RarityTier | null,
  wantSpecies: SpeciesId | null = null,
  askPetals: number | null = null,
): Promise<ActionResult<string>> {
  const { data, error } = await supabase.rpc('create_trade_offer', {
    p_pet_id: petId, p_want_rarity: wantRarity, p_want_species: wantSpecies, p_ask_petals: askPetals,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data as string };
}

export async function cancelTradeOffer(offerId: string): Promise<ActionResult> {
  const { error } = await supabase.rpc('cancel_trade_offer', { p_offer_id: offerId });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

// offeringPetId is only omitted against a Petals-priced listing (paying
// instead of offering a pet back) — the server rejects the mismatch either
// direction (a pet offered against a Petals ask, or no pet against a
// barter ask), this is just a thin wrapper.
export async function acceptTradeOffer(offerId: string, offeringPetId?: string): Promise<ActionResult> {
  const { error } = await supabase.rpc('accept_trade_offer', { p_offer_id: offerId, p_offering_pet_id: offeringPetId ?? null });
  if (error) {
    if (error.message.includes('INSUFFICIENT_PETALS')) return { ok: false, error: "You don't have enough Petals for that trade yet." };
    return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

// suggested_trade_price (migration 0083) — a real, live-computed price
// against current marketplace state (open want-offers vs. how many of
// that species currently exist), never fabricated. null if unavailable
// (neither the Edge Function nor the RPC deployed yet) or the species is
// unrecognized — callers should treat that as "no suggestion," not an
// error to surface.
//
// Task #322: this logic now lives primarily in the suggested-trade-price
// Edge Function (supabase/functions/), migrated off Postgres since it's a
// stable, no-lock read — safe to move, unlike anything in this schema that
// depends on a single-transaction advisory/row lock to stay race-safe.
// Prefers the Edge Function; falls back to the original RPC (still
// present, unused once the function is deployed) if it 404s or errors, so
// this is safe to ship before the function is actually deployed and needs
// no further client change once it is.
export async function getSuggestedTradePrice(speciesKey: SpeciesId): Promise<number | null> {
  const fn = await supabase.functions.invoke('suggested-trade-price', { body: { species_key: speciesKey } });
  if (!fn.error && fn.data && typeof fn.data.price === 'number') return fn.data.price;

  const { data, error } = await supabase.rpc('suggested_trade_price', { p_species_key: speciesKey });
  if (error || typeof data !== 'number') return null;
  return data;
}

// Combine 4 Full Grown pets of the same species + neon tier into one glowing
// pet at the next tier (migration 0058's combine_neon — the 4-in-1 swap
// happens atomically server-side, this just calls it).
export async function combineNeon(speciesKey: SpeciesId, neonLevel: number): Promise<ActionResult<UserPet>> {
  const { data, error } = await supabase.rpc('combine_neon', { p_species_key: speciesKey, p_neon_level: neonLevel });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data as UserPet };
}
