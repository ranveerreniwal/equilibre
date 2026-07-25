// ============================================================================
// lib/rewards.ts — the Petals-gated rewards shop from ORIGINAL.html (distinct
// from lib/pet.ts's pet-accessory closet). All 8 items purchase via the same
// purchase_item_petals() RPC (lib/pet.ts's purchase()), so owning one is just
// an inventory row like a pet accessory — screens check ownership via
// getInventory() and react accordingly (see profile.tsx, mind.tsx).
// ============================================================================

export type RewardKind = 'affirmations' | 'theme' | 'mood_icons' | 'avatar' | 'frame' | 'streak_freeze';

export interface Reward {
  key: string;
  label: string;
  glyph: string;
  cost: number;
  kind: RewardKind;
  sub?: string;
}

// Sunset and Midnight used to be paid entries here (theme_sunset/theme_midnight)
// — both themes are free now, selectable directly from the Theme picker with
// no Petals cost, so they're no longer part of the shop.
export const REWARDS: Reward[] = [
  { key: 'motivation_pack', label: 'Motivation Pack', glyph: '💪', cost: 250, kind: 'affirmations' },
  { key: 'mood_icons_custom', label: 'Custom Mood Icons', glyph: '🎭', cost: 450, kind: 'mood_icons' },
  {
    key: 'streak_freeze', label: 'Streak Freeze', glyph: '🧊', cost: 300, kind: 'streak_freeze',
    sub: 'Protects your streak if you miss a day. Used automatically.',
  },
  { key: 'avatar_fox', label: 'Fox Avatar', glyph: '🦊', cost: 800, kind: 'avatar' },
  { key: 'avatar_owl', label: 'Owl Avatar', glyph: '🦉', cost: 800, kind: 'avatar' },
  { key: 'gold_frame', label: 'Gold Profile Frame', glyph: '🖼️', cost: 1200, kind: 'frame' },
];

// Stackable rewards are consumed (qty decreases) rather than being a one-time
// unlock — the shop UI must keep offering them after purchase, unlike
// avatars/frames which lock to "Owned" forever after the first buy.
export function isStackableReward(kind: RewardKind): boolean {
  return kind === 'streak_freeze';
}
