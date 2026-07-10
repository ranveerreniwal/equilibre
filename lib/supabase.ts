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
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: ExpoSecureStoreAdapter,
    autoRefreshToken: true,   // silent background refresh
    persistSession: true,     // survive app reloads
    detectSessionInUrl: false,
  },
});
