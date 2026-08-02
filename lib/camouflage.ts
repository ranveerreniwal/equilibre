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
// ============================================================================

import { getJSON, setJSON } from './localStore';

export const CAMOUFLAGE_PREF_KEY = 'eq_camouflage_pref_v1';
export interface CamouflagePrefState { enabled: boolean }
export const DEFAULT_CAMOUFLAGE_PREF: CamouflagePrefState = { enabled: false };

// Reactive, not just a one-off read — Settings' toggle and
// CamouflageOverlay's shake listener are two independent mounts, and the
// listener needs to start/stop the instant the toggle changes, not just on
// the next app launch. Same pub-sub shape as `hidden` below.
let enabledCache = false;
const enabledListeners = new Set<(enabled: boolean) => void>();

export async function getCamouflageEnabled(): Promise<boolean> {
  enabledCache = (await getJSON(CAMOUFLAGE_PREF_KEY, DEFAULT_CAMOUFLAGE_PREF)).enabled;
  return enabledCache;
}
export async function setCamouflageEnabled(enabled: boolean): Promise<void> {
  await setJSON(CAMOUFLAGE_PREF_KEY, { enabled });
  enabledCache = enabled;
  enabledListeners.forEach((cb) => cb(enabled));
}
export function onCamouflageEnabledChange(cb: (enabled: boolean) => void): () => void {
  enabledListeners.add(cb);
  return () => enabledListeners.delete(cb);
}

// Runtime-only "currently hidden" signal — module-scoped so
// lib/CamouflageOverlay.tsx (mounted once at the root) is the one and only
// place that reads/writes it, same pub-sub shape as lib/levelUpBus.ts.
let hidden = false;
const listeners = new Set<(hidden: boolean) => void>();

export function isHidden(): boolean {
  return hidden;
}
export function setHidden(next: boolean) {
  if (next === hidden) return;
  hidden = next;
  listeners.forEach((cb) => cb(hidden));
}
export function onHiddenChange(cb: (hidden: boolean) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
