// ============================================================================
// lib/healthSync.ts — passive Apple Health / Google Fit sync (beta-testing
// feature pass, Aug 2026).
// ----------------------------------------------------------------------------
// Read-only, always: outdoor/exercise time and sleep, never anything
// written back to the OS health store (app.json's Info.plist description
// says this explicitly, and the permission scopes requested below only
// ever include read). Off by default — a real opt-in toggle in Profile,
// not something that starts pulling health data the moment the app is
// granted OS notification/location permission for something else.
//
// XP for what this reads is computed and awarded server-side
// (supabase/migrations/0084's sync_health_activity) — this module's job is
// only to read the OS store and hand real numbers to that RPC; see that
// migration's own header for why the trust/anti-abuse model here differs
// from every other XP-awarding path in this app (health data's source of
// truth is the OS, not something typed into this app's own UI).
// ============================================================================

import { Platform } from 'react-native';
import { supabase } from './supabase';
import { getJSON, setJSON } from './localStore';

export const HEALTH_SYNC_KEY = 'eq_health_sync_v1';
export interface HealthSyncState {
  enabled: boolean;
  lastSyncedAt: string | null;
}
export const DEFAULT_HEALTH_SYNC: HealthSyncState = { enabled: false, lastSyncedAt: null };

export async function getHealthSyncState(): Promise<HealthSyncState> {
  return getJSON(HEALTH_SYNC_KEY, DEFAULT_HEALTH_SYNC);
}

// react-native-health/react-native-google-fit are both native-only (no web
// module at all) — this app already treats "no web support" as a normal,
// expected case for several native-only libraries (expo-notifications'
// scheduling, expo-places-search), not something to work around here.
export function healthSyncAvailable(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

export async function requestHealthPermission(): Promise<boolean> {
  if (Platform.OS === 'ios') {
    try {
      const AppleHealthKit = require('react-native-health').default;
      return await new Promise<boolean>((resolve) => {
        AppleHealthKit.initHealthKit(
          {
            permissions: {
              read: [
                AppleHealthKit.Constants.Permissions.AppleExerciseTime,
                AppleHealthKit.Constants.Permissions.SleepAnalysis,
              ],
              write: [],
            },
          },
          (err: string) => resolve(!err),
        );
      });
    } catch {
      return false;
    }
  }
  if (Platform.OS === 'android') {
    try {
      const GoogleFit = require('react-native-google-fit').default;
      const { Scopes } = require('react-native-google-fit');
      const result = await GoogleFit.authorize({
        scopes: [Scopes.FITNESS_ACTIVITY_READ, Scopes.FITNESS_SLEEP_READ],
      });
      return !!result.success;
    } catch {
      return false;
    }
  }
  return false;
}

async function getOutdoorMinutesTodayIOS(): Promise<number> {
  const AppleHealthKit = require('react-native-health').default;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return new Promise((resolve) => {
    AppleHealthKit.getAppleExerciseTime(
      { startDate: start.toISOString(), endDate: new Date().toISOString() },
      (err: string, results: { value: number }[]) => {
        if (err || !results) return resolve(0);
        resolve(Math.round(results.reduce((sum, r) => sum + (r.value ?? 0), 0)));
      },
    );
  });
}

async function getOutdoorMinutesTodayAndroid(): Promise<number> {
  const GoogleFit = require('react-native-google-fit').default;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  try {
    const res = await GoogleFit.getActivitySamples({
      startDate: start.getTime(),
      endDate: Date.now(),
    });
    const totalMs = (res ?? []).reduce((sum: number, s: { end: number; start: number }) => sum + (s.end - s.start), 0);
    return Math.round(totalMs / 60000);
  } catch {
    return 0;
  }
}

async function getSleepHoursLastNightIOS(): Promise<number | null> {
  const AppleHealthKit = require('react-native-health').default;
  const start = new Date();
  start.setDate(start.getDate() - 1);
  start.setHours(12, 0, 0, 0); // noon yesterday — captures a normal overnight sleep window
  return new Promise((resolve) => {
    AppleHealthKit.getSleepSamples(
      { startDate: start.toISOString(), endDate: new Date().toISOString() },
      (err: string, results: { value: string; startDate: string; endDate: string }[]) => {
        if (err || !results?.length) return resolve(null);
        const asleepMs = results
          .filter((r) => r.value === 'ASLEEP' || r.value === 'INBED')
          .reduce((sum, r) => sum + (new Date(r.endDate).getTime() - new Date(r.startDate).getTime()), 0);
        resolve(asleepMs > 0 ? Math.round((asleepMs / 3600000) * 10) / 10 : null);
      },
    );
  });
}

async function getSleepHoursLastNightAndroid(): Promise<number | null> {
  const GoogleFit = require('react-native-google-fit').default;
  const start = new Date();
  start.setDate(start.getDate() - 1);
  start.setHours(12, 0, 0, 0);
  try {
    const res = await GoogleFit.getSleepSamples({ startDate: start.getTime(), endDate: Date.now() }, false);
    const asleepMs = (res ?? []).reduce((sum: number, s: { endDate: string; startDate: string }) =>
      sum + (new Date(s.endDate).getTime() - new Date(s.startDate).getTime()), 0);
    return asleepMs > 0 ? Math.round((asleepMs / 3600000) * 10) / 10 : null;
  } catch {
    return null;
  }
}

// Reads today's data and hands it to the server, which computes and awards
// any XP (migration 0084). Best-effort throughout, same posture as every
// other background sync in this app (lib/offlineQueue.ts's replay,
// lib/notifications.ts's registerPushToken) — a failed native read or
// network call here should never surface as a user-facing error; it just
// means today's sync didn't happen yet, and the next opportunistic call
// (app foreground) tries again.
export async function syncHealthActivity(): Promise<void> {
  if (!healthSyncAvailable()) return;
  const state = await getHealthSyncState();
  if (!state.enabled) return;

  try {
    const [outdoorMinutes, sleepHours] = await Promise.all([
      Platform.OS === 'ios' ? getOutdoorMinutesTodayIOS() : getOutdoorMinutesTodayAndroid(),
      Platform.OS === 'ios' ? getSleepHoursLastNightIOS() : getSleepHoursLastNightAndroid(),
    ]);
    await supabase.rpc('sync_health_activity', {
      p_outdoor_minutes: outdoorMinutes,
      p_sleep_hours: sleepHours,
    });
    await setJSON(HEALTH_SYNC_KEY, { ...state, lastSyncedAt: new Date().toISOString() });
  } catch {
    // best-effort — see header comment
  }
}

export async function enableHealthSync(): Promise<{ ok: boolean; error?: string }> {
  if (!healthSyncAvailable()) return { ok: false, error: 'Not available on this device.' };
  const granted = await requestHealthPermission();
  if (!granted) return { ok: false, error: 'Permission was not granted.' };
  await setJSON(HEALTH_SYNC_KEY, { enabled: true, lastSyncedAt: null });
  syncHealthActivity().catch(() => {});
  return { ok: true };
}

export async function disableHealthSync(): Promise<void> {
  const state = await getHealthSyncState();
  await setJSON(HEALTH_SYNC_KEY, { ...state, enabled: false });
}
