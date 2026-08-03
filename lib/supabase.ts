// ============================================================================
// lib/supabase.ts — the single Supabase client for the app.
// ----------------------------------------------------------------------------
// Uses Expo SecureStore for token persistence so sessions survive reloads
// (this is the "Token & Persistence Lifecycle" fix from the spec). Supabase's
// auth library handles silent refresh automatically once storage is wired.
// ============================================================================

import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { ChunkedSecureStore } from './chunkedSecureStore';
import { reportNetworkResult } from './offlineStatus';

// SecureStore is native-only; fall back to localStorage on web. Native writes
// go through ChunkedSecureStore since a Supabase session routinely exceeds
// SecureStore's ~2048-byte per-entry guidance.
const ExpoSecureStoreAdapter = {
  getItem: (key: string) =>
    Platform.OS === 'web'
      ? Promise.resolve(globalThis.localStorage?.getItem(key) ?? null)
      : ChunkedSecureStore.getItem(key),
  setItem: (key: string, value: string) =>
    Platform.OS === 'web'
      ? Promise.resolve(globalThis.localStorage?.setItem(key, value))
      : ChunkedSecureStore.setItem(key, value),
  removeItem: (key: string) =>
    Platform.OS === 'web'
      ? Promise.resolve(globalThis.localStorage?.removeItem(key))
      : ChunkedSecureStore.removeItem(key),
};

// These come from app config / .env — NEVER hard-code the service key here.
// Only the anon (public) key belongs in the client.
// L-04 (security audit): a bare `!` non-null assertion meant a missing env
// var crashed at the first supabase.* call with a cryptic "Cannot read
// property of undefined" rather than a clear message pointing at the actual
// problem — backend/lib/authed.ts already had proper null checks, this just
// brings the client in line with that.
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Missing Supabase configuration. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.');
}

// Labels network-layer failures (offline, DNS, connection refused — the
// request never even reached a server) with which endpoint they hit, before
// re-throwing unchanged. Every supabase.auth.*/from()/rpc() call across the
// app shares this one client, so this is the one place that can catch all of
// them instead of adding a try/catch at each of the ~15 call sites — without
// this, a failure here surfaces as a bare, unlabeled "TypeError: Network
// request failed" with no way to tell which call it came from. Doesn't
// change any response handling: callers still get whatever they already got.
const labeledFetch: typeof fetch = async (input, init) => {
  try {
    const res = await fetch(input, init);
    reportNetworkResult(true);
    return res;
  } catch (e: any) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    console.warn('[supabase] network request failed:', url.split('?')[0], e?.message);
    reportNetworkResult(false);
    throw e;
  }
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: ExpoSecureStoreAdapter,
    autoRefreshToken: true,   // silent background refresh
    persistSession: true,     // survive app reloads
    detectSessionInUrl: false,
    // M-05/L-12 (security audit): pins password-reset (and any other auth
    // redirect) to the PKCE code-exchange flow everywhere, instead of
    // leaving it unset and letting the implicit `#access_token=...` flow
    // occur depending on dashboard config. A token sitting in a URL
    // fragment is what a same-scheme deep-link-hijacking app could capture;
    // a one-time `?code=` that's already been exchanged is not.
    flowType: 'pkce',
  },
  global: {
    fetch: labeledFetch,
  },
});
