// ============================================================================
// lib/offlineStatus.ts — lightweight, reactive "are we currently offline"
// signal. No new native dependency (no NetInfo/expo-network, no rebuild) —
// piggybacks on lib/supabase.ts's labeledFetch, which already distinguishes
// a network-layer failure (offline, DNS, connection refused — the request
// never reached a server) from a normal HTTP error response, for every
// supabase.auth.*/from()/rpc() call across the app.
// ----------------------------------------------------------------------------
// This is a proxy, not true device connectivity: it can't tell "no signal"
// apart from "Supabase itself is briefly down." In practice the former is
// overwhelmingly the real-world case, and a stale "offline" reading always
// self-corrects the next time any request succeeds — a fine trade against
// adding a native networking module for something the app mostly needs as a
// gentle heads-up, not a hard gate.
// ============================================================================

let offline = false;
const listeners = new Set<(offline: boolean) => void>();

export function reportNetworkResult(ok: boolean) {
  if (ok === !offline) return;
  offline = !ok;
  listeners.forEach((cb) => cb(offline));
}

export function isOffline(): boolean {
  return offline;
}

export function onOfflineChange(cb: (offline: boolean) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
