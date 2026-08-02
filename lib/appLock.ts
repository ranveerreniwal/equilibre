// ============================================================================
// lib/appLock.ts — optional app-level PIN lock + Decoy PIN.
// ----------------------------------------------------------------------------
// Off by default. When turned on in Settings, opening (or resuming) the app
// requires a PIN. A SEPARATE decoy PIN can also be set: entering it unlocks
// into the real app but with lib/decoyMode.ts's flag set, which a small
// number of the most sensitive screens (Journal, Community — see their own
// files) read to show blank/generic data instead of anything real, for a
// moment when someone is forced to hand over and unlock their phone.
//
// PINs are stored directly in expo-secure-store (iOS Keychain-backed
// encryption at rest already, no extra hashing layer added on top — this is
// the same trust boundary this app already relies on for the Supabase
// session token itself, see lib/supabase.ts).
// ----------------------------------------------------------------------------
// HONEST SCOPE, not a full vault: this protects against someone glancing at
// or briefly poking around a handed-over phone. It does NOT protect against:
//   - a technically sophisticated adversary who inspects the device/network
//   - anyone with access to the Supabase project directly
//   - any screen not explicitly listed in a given screen's own decoy-mode
//     comment as reading lib/decoyMode.ts
// Don't extend what this is trusted for beyond that without extending the
// actual coverage first.
// ============================================================================

import * as SecureStore from 'expo-secure-store';
import { getJSON, setJSON } from './localStore';

const REAL_PIN_KEY = 'eq_app_lock_real_pin';
const DECOY_PIN_KEY = 'eq_app_lock_decoy_pin';

export const APP_LOCK_PREF_KEY = 'eq_app_lock_pref_v1';
export interface AppLockPrefState { enabled: boolean }
export const DEFAULT_APP_LOCK_PREF: AppLockPrefState = { enabled: false };

export async function isAppLockEnabled(): Promise<boolean> {
  return (await getJSON(APP_LOCK_PREF_KEY, DEFAULT_APP_LOCK_PREF)).enabled;
}

export async function hasDecoyPin(): Promise<boolean> {
  return !!(await SecureStore.getItemAsync(DECOY_PIN_KEY));
}

export async function enableAppLock(realPin: string, decoyPin?: string): Promise<void> {
  await SecureStore.setItemAsync(REAL_PIN_KEY, realPin);
  if (decoyPin) await SecureStore.setItemAsync(DECOY_PIN_KEY, decoyPin);
  await setJSON(APP_LOCK_PREF_KEY, { enabled: true });
}

export async function disableAppLock(): Promise<void> {
  await SecureStore.deleteItemAsync(REAL_PIN_KEY).catch(() => {});
  await SecureStore.deleteItemAsync(DECOY_PIN_KEY).catch(() => {});
  await setJSON(APP_LOCK_PREF_KEY, { enabled: false });
}

export type UnlockResult = 'real' | 'decoy' | 'wrong';

export async function verifyPin(pin: string): Promise<UnlockResult> {
  const real = await SecureStore.getItemAsync(REAL_PIN_KEY);
  if (real && pin === real) return 'real';
  const decoy = await SecureStore.getItemAsync(DECOY_PIN_KEY);
  if (decoy && pin === decoy) return 'decoy';
  return 'wrong';
}
