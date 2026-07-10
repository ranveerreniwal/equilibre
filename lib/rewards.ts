// ============================================================================
// lib/rewards.ts — the Petals-gated rewards shop from ORIGINAL.html (distinct
// from lib/pet.ts's pet-accessory closet). All 8 items purchase via the same
// purchase_item_petals() RPC (lib/pet.ts's purchase()), so owning one is just
// an inventory row like a pet accessory — screens check ownership via
// getInventory() and react accordingly (see profile.tsx, mind.tsx).
// ============================================================================

export type RewardKind = 'affirmations' | 'theme' | 'mood_icons' | 'avatar' | 'frame';

export interface Reward {
  key: string;
  label: string;
  glyph: string;
  cost: number;
  kind: RewardKind;
}

export const REWARDS: Reward[] = [
  { key: 'motivation_pack', label: 'Motivation Pack', glyph: '💪', cost: 250, kind: 'affirmations' },
  { key: 'theme_sunset', label: 'Sunset Theme', glyph: '🌇', cost: 500, kind: 'theme' },
  { key: 'mood_icons_custom', label: 'Custom Mood Icons', glyph: '🎭', cost: 450, kind: 'mood_icons' },
  { key: 'avatar_fox', label: 'Fox Avatar', glyph: '🦊', cost: 800, kind: 'avatar' },
  { key: 'avatar_owl', label: 'Owl Avatar', glyph: '🦉', cost: 800, kind: 'avatar' },
  { key: 'theme_midnight', label: 'Midnight Theme', glyph: '🌌', cost: 900, kind: 'theme' },
  { key: 'gold_frame', label: 'Gold Profile Frame', glyph: '🖼️', cost: 1200, kind: 'frame' },
];
