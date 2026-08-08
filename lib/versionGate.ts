// ============================================================================
// lib/versionGate.ts — checks the running app's version against
// public.app_config's 'min_supported_version' (migration 0070). Runs
// signed-in or signed-out (the row is publicly readable) so a stale install
// gets caught before it can even reach the auth/session gate.
// ============================================================================

import Constants from 'expo-constants';
import { supabase } from './supabase';

function parseVersion(v: string): number[] {
  return v.split('.').map((n) => parseInt(n, 10) || 0);
}

// True if `current` is strictly below `minimum`, comparing major.minor.patch
// in order. Missing/non-numeric segments count as 0.
export function isBelowMinVersion(current: string, minimum: string): boolean {
  const c = parseVersion(current);
  const m = parseVersion(minimum);
  for (let i = 0; i < Math.max(c.length, m.length); i++) {
    const cv = c[i] ?? 0;
    const mv = m[i] ?? 0;
    if (cv !== mv) return cv < mv;
  }
  return false;
}

export function currentAppVersion(): string {
  return Constants.expoConfig?.version ?? '0.1.0';
}

// Best-effort: any failure (offline, table not migrated yet) reports "no
// update needed" rather than risking a permanent lockout screen over a
// network blip. It only ever blocks on a confirmed, explicit minimum.
export async function checkMinVersion(): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('app_config')
      .select('value')
      .eq('key', 'min_supported_version')
      .single();
    if (error || !data) return false;
    const minVersion = data.value as string;
    return isBelowMinVersion(currentAppVersion(), minVersion);
  } catch {
    return false;
  }
}
