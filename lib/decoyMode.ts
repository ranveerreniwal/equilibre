// ============================================================================
// lib/decoyMode.ts — runtime-only "did the last unlock use the decoy PIN"
// signal. Not persisted (resets on every fresh app launch, same reasoning as
// lib/camouflage.ts's `hidden`) — the small number of screens that check
// this (see each screen's own decoy-mode comment) read it to show blank/
// generic content instead of anything real while it's true.
// ============================================================================

let decoy = false;
const listeners = new Set<(decoy: boolean) => void>();

export function isDecoyMode(): boolean {
  return decoy;
}
export function setDecoyMode(next: boolean) {
  if (next === decoy) return;
  decoy = next;
  listeners.forEach((cb) => cb(decoy));
}
export function onDecoyModeChange(cb: (decoy: boolean) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
