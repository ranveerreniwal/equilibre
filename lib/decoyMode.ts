// ============================================================================
// lib/decoyMode.ts — runtime-only "did the last unlock use the decoy PIN"
// signal. Not persisted (resets on every fresh app launch, same reasoning as
// lib/camouflage.ts's `hidden`) — the small number of screens that check
// this (see each screen's own decoy-mode comment) read it to show blank/
// generic content instead of anything real while it's true.
//
// Backed by a Zustand store (task #323) instead of a hand-rolled Set of
// callbacks — same external API (isDecoyMode/setDecoyMode/
// onDecoyModeChange), unchanged for every existing call site.
// ============================================================================

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

interface DecoyStore {
  decoy: boolean;
}

const useDecoyStore = create<DecoyStore>()(subscribeWithSelector((): DecoyStore => ({ decoy: false })));

export function isDecoyMode(): boolean {
  return useDecoyStore.getState().decoy;
}
export function setDecoyMode(next: boolean) {
  if (next === useDecoyStore.getState().decoy) return;
  useDecoyStore.setState({ decoy: next });
}
export function onDecoyModeChange(cb: (decoy: boolean) => void): () => void {
  return useDecoyStore.subscribe((s) => s.decoy, cb);
}
