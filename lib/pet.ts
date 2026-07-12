// ============================================================================
// lib/pet.ts — pet mood + inventory logic.
// ----------------------------------------------------------------------------
// The pet's mood mirrors the user: we average their recent check-in moods (last
// 72h) and map that to an expression. Accessories are bought via purchase_item
// (server-authoritative XP spend), and the owned set comes from the inventory
// table.
// ============================================================================

import { supabase } from './supabase';

export type PetMood = 'happy' | 'content' | 'low' | 'neutral';

export interface Accessory { key: string; label: string; glyph: string; cost: number; }

export const ACCESSORIES: Accessory[] = [
  { key: 'pet_bow',    label: 'Bow',    glyph: '🎀', cost: 30 },
  { key: 'pet_glasses',label: 'Glasses',glyph: '🕶️', cost: 40 },
  { key: 'pet_hat',    label: 'Top Hat',glyph: '🎩', cost: 50 },
  { key: 'pet_crown',  label: 'Crown',  glyph: '👑', cost: 100 },
];

export async function getPetMood(): Promise<PetMood> {
  const since = new Date(Date.now() - 72 * 3600 * 1000).toISOString();
  const { data } = await supabase
    .from('checkins')
    .select('mood')
    .gte('created_at', since);
  const moods = (data ?? []).map((r: { mood: number }) => r.mood);
  if (moods.length === 0) return 'neutral';
  const avg = moods.reduce((a: number, b: number) => a + b, 0) / moods.length;
  if (avg >= 7) return 'happy';
  if (avg >= 5) return 'content';
  return 'low';
}

export async function getInventory(): Promise<Record<string, number>> {
  const { data } = await supabase.from('inventory').select('item_key, qty');
  const map: Record<string, number> = {};
  for (const row of data ?? []) map[row.item_key] = row.qty;
  return map;
}

// Spends Petals, never XP — buying things never lowers your level. Returns
// the new Petals balance on success, or throws with 'INSUFFICIENT_PETALS'.
// `cost` is kept as a parameter only so existing call sites (which show it
// in confirm text before the balance is even checked) don't need to change
// — the server no longer trusts it. The real price is looked up server-side
// from itemKey alone (migration 0026's purchase_item_petals_catalog),
// closing a hole where a direct RPC call could name its own price.
export async function purchase(itemKey: string, cost: number): Promise<number> {
  const { data, error } = await supabase.rpc('purchase_item_petals_catalog', { p_item_key: itemKey });
  if (error) {
    if (error.message.includes('INSUFFICIENT_PETALS')) throw new Error('INSUFFICIENT_PETALS');
    throw new Error(error.message);
  }
  return data as number;
}
