// ============================================================================
// lib/localStore.ts — on-device JSON persistence for the local-only trackers
// (today's challenges, tobacco/alcohol/study/screen-time logs). These have no
// Supabase tables yet, so they live in AsyncStorage per CLAUDE.md's rule that
// new features get a working NON-AI, non-backend fallback first.
// ============================================================================

import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ChunkedSecureStore } from './chunkedSecureStore';

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// M-06 (security audit): substance-use logs (tobacco/alcohol/vape), the AI
// consent decision, and trusted support contacts were stored the same way as
// every other local-only tracker — plain AsyncStorage, unencrypted on both
// iOS (a SQLite file) and Android (SharedPreferences), readable from a
// device backup or on a jailbroken/rooted device. These specific keys route
// through the same OS-level secure storage the Supabase session itself
// already uses (ChunkedSecureStore -> Keychain/Keystore-backed), keyed off
// the storage key here rather than at each call site — Home's tile
// summaries, the weekly PDF export, and badge stats all read these same
// keys via getJSON/useLocalState, and picking the backend per-key means none
// of those call sites need to change (or risk drifting onto the wrong
// backend for the same key). Web has no Keychain equivalent — falls back to
// localStorage there, same precedent as lib/supabase.ts's session storage.
const SECURE_KEYS = new Set([
  'eq_tobacco_v1',
  'eq_alcohol_v1',
  'eq_vape_v1',
  'eq_screen_v1',
  'eq_ai_consent_v1',
  'eq_support_contacts_v1',
  // The offline write queue (lib/offlineQueue.ts) can hold a full journal
  // entry's text at rest while waiting to sync — same sensitivity bar as
  // the keys above, even though journal entries normally live server-side
  // only and never touch plain AsyncStorage.
  'eq_offline_queue_v1',
]);

const secureStorage = {
  getItem: (key: string): Promise<string | null> =>
    Platform.OS === 'web'
      ? Promise.resolve(globalThis.localStorage?.getItem(key) ?? null)
      : ChunkedSecureStore.getItem(key),
  setItem: (key: string, value: string): Promise<void> =>
    Platform.OS === 'web'
      ? Promise.resolve(globalThis.localStorage?.setItem(key, value))
      : ChunkedSecureStore.setItem(key, value),
  removeItem: (key: string): Promise<void> =>
    Platform.OS === 'web'
      ? Promise.resolve(globalThis.localStorage?.removeItem(key))
      : ChunkedSecureStore.removeItem(key),
};

const storageFor = (key: string) => (SECURE_KEYS.has(key) ? secureStorage : AsyncStorage);

// Real installs already have data sitting in plain AsyncStorage under these
// exact keys from before this change — switching backends outright would
// make a real user's tobacco quit-date/relapse count or alcohol log look
// silently wiped. One-time lazy migration: the first read after this ships
// checks the OLD backend, and if something's there, moves it over and
// clears the old copy, so it's transparent to every existing call site.
async function migrateToSecureIfNeeded(key: string): Promise<string | null> {
  const secureRaw = await secureStorage.getItem(key);
  if (secureRaw != null) return secureRaw;
  const legacyRaw = await AsyncStorage.getItem(key);
  if (legacyRaw == null) return null;
  await secureStorage.setItem(key, legacyRaw);
  await AsyncStorage.removeItem(key);
  return legacyRaw;
}

export async function getJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = SECURE_KEYS.has(key) ? await migrateToSecureIfNeeded(key) : await storageFor(key).getItem(key);
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw);
    // Shallow-merge onto the default so a field added to a tracker's shape
    // (e.g. StudyState.flashcards) doesn't come back undefined for a user
    // whose AsyncStorage predates it. Arrays keep full-replace semantics —
    // only plain-object trackers get merged.
    if (isPlainObject(fallback) && isPlainObject(parsed)) {
      return { ...fallback, ...parsed } as T;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export async function setJSON(key: string, value: unknown): Promise<void> {
  try {
    await storageFor(key).setItem(key, JSON.stringify(value));
  } catch (e) {
    // Best-effort; local trackers are non-critical, so this still doesn't
    // surface to the user or block anything — but a full/corrupt AsyncStorage
    // silently dropping every write was invisible even in dev. At minimum
    // this is now visible in logs instead of vanishing outright.
    console.error('[localStore] setJSON failed', key, e);
  }
}

export async function removeJSON(key: string): Promise<void> {
  try {
    await storageFor(key).removeItem(key);
  } catch (e) {
    console.error('[localStore] removeJSON failed', key, e);
  }
}

// A useState that loads from AsyncStorage once and persists every update.
// `loaded` lets screens avoid a flash of default content before the real
// value arrives.
export function useLocalState<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void, boolean] {
  const [value, setValue] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getJSON(key, initial).then((v) => {
      if (!cancelled) {
        setValue(v);
        setLoaded(true);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const update = useCallback(
    (v: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const next = typeof v === 'function' ? (v as (p: T) => T)(prev) : v;
        setJSON(key, next);
        return next;
      });
    },
    [key],
  );

  return [value, update, loaded];
}

// M21: strips control/non-printable and zero-width characters from a
// user-entered display name before it's saved — a name field with a
// maxLength but no character filtering could otherwise store zero-width
// joiners or control codes that render oddly (or invisibly) elsewhere the
// name is shown. Written with explicit \uXXXX escapes rather than pasted
// invisible characters, which would be unreviewable in a diff.
export function sanitizeName(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2060\ufeff]/g, '').trim();
}

export function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function daysBetween(a: Date, b: Date): number {
  const ms = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() -
    new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  return Math.floor(ms / (24 * 3600 * 1000));
}
