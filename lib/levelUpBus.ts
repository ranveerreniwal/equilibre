// ============================================================================
// lib/levelUpBus.ts — detects "you just crossed a level boundary" without any
// per-screen wiring.
// ----------------------------------------------------------------------------
// A module-level cache (not per-hook-instance) so every independent
// useProfile() call site across the app shares the same "last known XP",
// and a tiny subscribe/emit pair so a single root-mounted overlay
// (lib/LevelUpOverlay.tsx) can react regardless of which screen triggered
// the award. recordXp() is called from exactly two places: awardXp() in
// lib/actions.ts (the single choke point every XP-earning action already
// goes through) and useProfile()'s refresh() (which seeds/syncs the cache
// on every profile fetch, including the very first one — knownXp starts
// null, so a fresh app open never false-triggers a celebration for XP the
// user already had before this session).
//
// Backed by a Zustand store (task #323) instead of a hand-rolled Set of
// callbacks — same external API (recordXp/getKnownXp/onLevelUp), so every
// existing call site is unchanged. levelUpSeq is a monotonic counter
// bumped only on a real level-up (never on every recordXp call), so
// subscribers fire exactly once per crossing, same as before.
// ============================================================================

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { levelForXp } from './xp';

interface LevelUpStore {
  knownXp: number | null;
  levelUpSeq: number;
  lastLevel: number | null;
}

const useLevelUpStore = create<LevelUpStore>()(
  subscribeWithSelector((): LevelUpStore => ({ knownXp: null, levelUpSeq: 0, lastLevel: null })),
);

export function recordXp(newXp: number): void {
  const { knownXp } = useLevelUpStore.getState();
  if (knownXp !== null) {
    const before = levelForXp(knownXp);
    const after = levelForXp(newXp);
    if (after > before) {
      useLevelUpStore.setState((s) => ({ knownXp: newXp, levelUpSeq: s.levelUpSeq + 1, lastLevel: after }));
      return;
    }
  }
  useLevelUpStore.setState({ knownXp: newXp });
}

// Beta-testing finding (Aug 2026): screens showed a hardcoded "+N XP" toast
// on every successful awardXp() call, even when award_xp_for_reason()
// silently declined to award anything (a cooldown/dedupe guard — see that
// function's own comments — returns the unchanged current XP rather than
// erroring, so the RPC call "succeeds" either way). lib/actions.ts's
// awardXp() uses this snapshot, taken before firing the RPC, to tell a real
// award apart from a no-op by comparing against the RPC's own returned
// total — not guessing client-side the way saveValues()'s xpAwarded (a
// different, pre-existing flag) does.
export function getKnownXp(): number | null {
  return useLevelUpStore.getState().knownXp;
}

export function onLevelUp(cb: (level: number) => void): () => void {
  return useLevelUpStore.subscribe(
    (s) => s.levelUpSeq,
    () => {
      const { lastLevel } = useLevelUpStore.getState();
      if (lastLevel !== null) cb(lastLevel);
    },
  );
}
