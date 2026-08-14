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
//
// Backed by a Zustand store (task #323) instead of a hand-rolled Set of
// callbacks — same external API (emitBadgeUnlocked/onBadgeUnlocked). seq is
// a monotonic counter bumped on every emit, including two of the same
// badge in a row (shouldn't happen given the caller's own dedupe, but this
// stays edge-triggered either way rather than silently swallowing a
// same-value "change").
// ============================================================================

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { BadgeDef } from './badges';

interface BadgeUnlockStore {
  seq: number;
  lastBadge: BadgeDef | null;
}

const useBadgeUnlockStore = create<BadgeUnlockStore>()(
  subscribeWithSelector((): BadgeUnlockStore => ({ seq: 0, lastBadge: null })),
);

export function emitBadgeUnlocked(badge: BadgeDef): void {
  useBadgeUnlockStore.setState((s) => ({ seq: s.seq + 1, lastBadge: badge }));
}

export function onBadgeUnlocked(cb: (badge: BadgeDef) => void): () => void {
  return useBadgeUnlockStore.subscribe(
    (s) => s.seq,
    () => {
      const { lastBadge } = useBadgeUnlockStore.getState();
      if (lastBadge) cb(lastBadge);
    },
  );
}
