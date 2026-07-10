// ============================================================================
// lib/ThemeProvider.tsx — provides the active palette + a persisted toggle.
// ----------------------------------------------------------------------------
// Wrap the app once (in app/_layout.tsx). The chosen mode persists via
// SecureStore so it survives reloads. useTheme() gives screens the live palette
// and a toggle. This is what makes "dark mode" a real app-wide setting rather
// than a per-screen hack.
//
// 'sunset' and 'midnight' are Petals-shop purchases (lib/rewards.ts) — this
// provider doesn't enforce ownership itself (same as pet accessories, that's
// a UI-level gate), it just knows how to render them once selected.
// ============================================================================

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { light, dark, sunset, midnight, Palette } from './theme';

type Mode = 'light' | 'dark' | 'system' | 'sunset' | 'midnight';
const MODES: Mode[] = ['light', 'dark', 'system', 'sunset', 'midnight'];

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

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY).then((saved) => {
      if (saved && (MODES as string[]).includes(saved)) {
        setModeState(saved as Mode);
      }
    });
  }, []);

  const setMode = useCallback((m: Mode) => {
    setModeState(m);
    SecureStore.setItemAsync(STORAGE_KEY, m).catch(() => {});
  }, []);

  const systemIsDark = mode === 'system' && system === 'dark';
  const isDark = mode === 'dark' || mode === 'midnight' || systemIsDark;

  const palette =
    mode === 'sunset' ? sunset :
    mode === 'midnight' ? midnight :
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
