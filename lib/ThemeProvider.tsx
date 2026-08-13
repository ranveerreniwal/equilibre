// ============================================================================
// lib/ThemeProvider.tsx — provides the active palette + a persisted toggle.
// ----------------------------------------------------------------------------
// Wrap the app once (in app/_layout.tsx). The chosen mode persists via
// SecureStore so it survives reloads. useTheme() gives screens the live palette
// and a toggle. This is what makes "dark mode" a real app-wide setting rather
// than a per-screen hack.
//
// 'sunset' and 'midnight' are free, selectable directly from the Theme picker
// (lib/rewards.ts's header notes they used to be Petals-shop purchases, no
// longer). 'system' + a dark OS appearance renders the Midnight palette
// specifically, not the plainer 'dark' one — Midnight is designed as this
// app's real dark mode; 'dark' stays around as its own distinct explicit
// picker option for anyone who prefers it over Midnight.
// ============================================================================

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useColorScheme, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { light, dark, sunset, midnight, Palette } from './theme';

type Mode = 'light' | 'dark' | 'system' | 'sunset' | 'midnight';
const MODES: Mode[] = ['light', 'dark', 'system', 'sunset', 'midnight'];

// expo-secure-store has no real web implementation (its web module is a bare
// {} — calling getItemAsync/setItemAsync on web throws) so this branches to
// localStorage on web, same fix already applied to session storage in
// lib/supabase.ts's ExpoSecureStoreAdapter.
const ThemeStorage = {
  getItem: (key: string): Promise<string | null> =>
    Platform.OS === 'web'
      ? Promise.resolve(globalThis.localStorage?.getItem(key) ?? null)
      : SecureStore.getItemAsync(key),
  setItem: (key: string, value: string): Promise<void> =>
    Platform.OS === 'web'
      ? Promise.resolve(globalThis.localStorage?.setItem(key, value))
      : SecureStore.setItemAsync(key, value),
};

interface ThemeContextValue {
  palette: Palette;
  mode: Mode;
  isDark: boolean;
  setMode: (m: Mode) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = 'eq_theme_mode';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme(); // 'light' | 'dark' | null
  const [mode, setModeState] = useState<Mode>('system');
  // Web hydration mismatch fix (Aug 2026 beta-testing finding): static
  // export has no per-request server, so the pre-built HTML always guesses
  // 'light' — SSR has no access to localStorage or matchMedia. Two earlier
  // attempts at this (see git history on this file) tried to make the
  // CLIENT's first render immediately correct instead, which only moved
  // the mismatch earlier and made hydration's mismatch-recovery path do
  // more work, not less — and that recovery path is the actually-unreliable
  // part: confirmed live that nested screen content (not just the root
  // background, which app/+html.tsx's script already pre-paints before
  // hydration) could get permanently stuck on the server's guess instead
  // of ever correcting, on ordinary cold loads of any route, not just deep
  // links. `mounted` inverts the approach: force `palette` to match the
  // server's guess (`light`) for the client's first render too, same as
  // before, so hydration NEVER has anything to reconcile for palette
  // consumers — then flip to the real palette in an effect, which is a
  // perfectly ordinary post-mount state update, not a hydration-time
  // reconciliation, and those are the update path that's actually reliable
  // here. `mode`/`isDark`/`setMode`/`toggle` stay real immediately (no
  // interactivity cost); only the derived `palette` value is gated, so a
  // dark-mode user still gets one small, real, self-correcting flash on
  // nested content — the original, explicitly-accepted tradeoff — instead
  // of a coin-flip chance of staying wrong forever.
  //
  // Web-only (audit finding, Aug 2026): native has no SSR/hydration step to
  // mismatch against -- the app boots straight into one real render,
  // already correct from the first frame. Gating it there too would force
  // an ARTIFICIAL flash-of-light on every native cold launch for a
  // Midnight/Dark/Sunset user (mounted starts false, one frame paints
  // light, the effect fires, the next frame corrects it) -- a regression
  // this fix would introduce, not fix, and nothing here holds the splash
  // screen to mask it (no expo-splash-screen usage in this app).
  const [mounted, setMounted] = useState(Platform.OS !== 'web');

  useEffect(() => {
    ThemeStorage.getItem(STORAGE_KEY).then((saved) => {
      if (saved && (MODES as string[]).includes(saved)) {
        setModeState(saved as Mode);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  const setMode = useCallback((m: Mode) => {
    setModeState(m);
    ThemeStorage.setItem(STORAGE_KEY, m).catch(() => {});
  }, []);

  const systemIsDark = mode === 'system' && system === 'dark';
  const isDark = mode === 'dark' || mode === 'midnight' || systemIsDark;

  const palette = !mounted ? light :
    mode === 'sunset' ? sunset :
    mode === 'midnight' || systemIsDark ? midnight :
    isDark ? dark : light;

  const toggle = useCallback(() => {
    setMode(isDark ? 'light' : 'dark');
  }, [isDark, setMode]);

  return (
    <ThemeContext.Provider value={{ palette, mode, isDark, setMode, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
