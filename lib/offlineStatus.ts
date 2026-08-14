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
//
// Backed by a Zustand store (task #323) instead of a hand-rolled Set of
// callbacks — same external API (reportNetworkResult/isOffline/
// onOfflineChange), unchanged for every existing call site.
// ============================================================================

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

interface OfflineStore {
  offline: boolean;
}

const useOfflineStore = create<OfflineStore>()(subscribeWithSelector((): OfflineStore => ({ offline: false })));

export function reportNetworkResult(ok: boolean) {
  const { offline } = useOfflineStore.getState();
  if (ok === !offline) return;
  useOfflineStore.setState({ offline: !ok });
}

export function isOffline(): boolean {
  return useOfflineStore.getState().offline;
}

export function onOfflineChange(cb: (offline: boolean) => void): () => void {
  return useOfflineStore.subscribe((s) => s.offline, cb);
}
