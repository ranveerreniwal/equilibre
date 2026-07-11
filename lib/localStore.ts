// ============================================================================
// lib/localStore.ts — on-device JSON persistence for the local-only trackers
// (today's challenges, tobacco/alcohol/study/screen-time logs). These have no
// Supabase tables yet, so they live in AsyncStorage per CLAUDE.md's rule that
// new features get a working NON-AI, non-backend fallback first.
// ============================================================================

import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

export async function getJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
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
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Best-effort; local trackers are non-critical.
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

export function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function daysBetween(a: Date, b: Date): number {
  const ms = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() -
    new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  return Math.floor(ms / (24 * 3600 * 1000));
}
