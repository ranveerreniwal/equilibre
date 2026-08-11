// ============================================================================
// lib/badgeUnlockBus.ts — tiny subscribe/emit pair so a single root-mounted
// overlay (lib/BadgeUnlockOverlay.tsx) can celebrate a badge the instant it's
// earned, regardless of which screen triggered it — same "no per-screen
// wiring" shape as lib/levelUpBus.ts's onLevelUp/recordXp.
// ----------------------------------------------------------------------------
// Unlike levelUpBus, this doesn't need its own "last known" cache: the one
// call site (lib/badgeStats.ts's loadFullBadgeStats) already computes
// "newly earned this call" itself (comparing the fresh earnedBadgeKeys set
// against each badge's live condition) to decide whether to fire the
// record_badge_earned RPC — emitBadgeUnlocked() just piggybacks on that same
// already-deduped signal instead of re-deriving it.
// ============================================================================

import { BadgeDef } from './badges';

const listeners = new Set<(badge: BadgeDef) => void>();

export function emitBadgeUnlocked(badge: BadgeDef): void {
  listeners.forEach((cb) => cb(badge));
}

export function onBadgeUnlocked(cb: (badge: BadgeDef) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
