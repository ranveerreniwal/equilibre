// ============================================================================
// lib/camouflage.ts — Quick Hide / Camouflage mode.
// ----------------------------------------------------------------------------
// Opt-in (off by default — an accidental shake shouldn't dump someone into a
// full-screen decoy with no warning the first time it happens). When
// enabled, shaking the phone instantly covers Équilibre with a plain decoy
// "Notes" screen (lib/CamouflageOverlay.tsx) — no Équilibre branding, colors,
// or fonts anywhere in it, so a glance at the screen reads as a boring notes
// app, not a wellness app. Triple-tapping the decoy screen returns to the
// real app.
// ----------------------------------------------------------------------------
// State is intentionally NOT persisted across app restarts: force-quitting
// is itself a way out of a bad moment, and a "still hidden" flag surviving a
// relaunch could strand someone in the decoy screen with no obvious way back
// if something about the trigger misfires.
//
// Backed by a Zustand store (task #323) instead of two hand-rolled Sets of
// callbacks — same external API (getCamouflageEnabled/setCamouflageEnabled/
// onCamouflageEnabledChange/isHidden/setHidden/onHiddenChange), unchanged
// for every existing call site. The two pieces of state (persisted
// `enabled` preference, runtime-only `hidden`) live in one store since
// they're read/written independently but share the same subscribe shape.
// ============================================================================

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { getJSON, setJSON } from './localStore';

export const CAMOUFLAGE_PREF_KEY = 'eq_camouflage_pref_v1';
export interface CamouflagePrefState { enabled: boolean }
export const DEFAULT_CAMOUFLAGE_PREF: CamouflagePrefState = { enabled: false };

interface CamouflageStore {
  enabled: boolean;
  hidden: boolean;
}

const useCamouflageStore = create<CamouflageStore>()(
  subscribeWithSelector((): CamouflageStore => ({ enabled: false, hidden: false })),
);

// Reactive, not just a one-off read — Settings' toggle and
// CamouflageOverlay's shake listener are two independent mounts, and the
// listener needs to start/stop the instant the toggle changes, not just on
// the next app launch.
export async function getCamouflageEnabled(): Promise<boolean> {
  const enabled = (await getJSON(CAMOUFLAGE_PREF_KEY, DEFAULT_CAMOUFLAGE_PREF)).enabled;
  useCamouflageStore.setState({ enabled });
  return enabled;
}
export async function setCamouflageEnabled(enabled: boolean): Promise<void> {
  await setJSON(CAMOUFLAGE_PREF_KEY, { enabled });
  useCamouflageStore.setState({ enabled });
}
export function onCamouflageEnabledChange(cb: (enabled: boolean) => void): () => void {
  return useCamouflageStore.subscribe((s) => s.enabled, cb);
}

// Runtime-only "currently hidden" signal — module-scoped so
// lib/CamouflageOverlay.tsx (mounted once at the root) is the one and only
// place that reads/writes it.
export function isHidden(): boolean {
  return useCamouflageStore.getState().hidden;
}
export function setHidden(next: boolean) {
  if (next === useCamouflageStore.getState().hidden) return;
  useCamouflageStore.setState({ hidden: next });
}
export function onHiddenChange(cb: (hidden: boolean) => void): () => void {
  return useCamouflageStore.subscribe((s) => s.hidden, cb);
}
