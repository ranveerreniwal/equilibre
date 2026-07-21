// ============================================================================
// lib/api.ts — client-side caller for our own backend API routes.
// ----------------------------------------------------------------------------
// The API routes (letters, journal-prompt, weekly-reflection, location) expect
// the user's Supabase access token as a Bearer header. This helper attaches it
// and returns parsed JSON, so screens don't repeat the plumbing.
//
// A relative path like fetch('/api/x') only resolves on web, where there's a
// browser origin to resolve it against. On native there is none, so every
// call failed with "Network request failed" — apiBase() below resolves an
// absolute origin instead: EXPO_PUBLIC_API_BASE_URL if set (for a deployed
// build pointing at a hosted API), else the Metro dev server's own host in
// dev (Expo Router serves API routes from the same dev server on native too).
// ============================================================================

import Constants from 'expo-constants';
import { Platform, NativeModules } from 'react-native';
import { supabase } from './supabase';

function apiBase(): string {
  if (Platform.OS === 'web') return ''; // real browser origin — relative works
  const override = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (override) return override.replace(/\/$/, '');
  const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.5:8081"
  if (hostUri) return `http://${hostUri.split(',')[0]}`;
  // hostUri isn't reliably populated in a bare/dev-client build (unlike
  // classic managed Expo Go) — fall back to parsing the packager host
  // straight out of the loaded bundle's own script URL, which RN always
  // sets, e.g. "http://192.168.1.5:8081/.expo/.virtual-metro-entry.bundle?...".
  const scriptURL: string | undefined = NativeModules.SourceCode?.scriptURL;
  const match = scriptURL?.match(/^https?:\/\/([^/]+)/);
  if (match) return `http://${match[1]}`;
  return '';
}

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiGet<T = any>(path: string): Promise<T | null> {
  const url = `${apiBase()}${path}`;
  try {
    const headers = await authHeader();
    const res = await fetch(url, { headers });
    return await res.json();
  } catch (e: any) {
    console.warn('apiGet failed', url, e?.message);
    return null;
  }
}

export async function apiPost<T = any>(path: string, body: unknown): Promise<T | null> {
  const url = `${apiBase()}${path}`;
  try {
    const headers = { 'content-type': 'application/json', ...(await authHeader()) };
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    return await res.json();
  } catch (e: any) {
    console.warn('apiPost failed', url, e?.message);
    return null;
  }
}
