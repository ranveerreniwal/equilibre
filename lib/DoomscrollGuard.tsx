// ============================================================================
// lib/DoomscrollGuard.tsx — mounts the Doomscroll Interceptor's foreground
// clock (lib/doomscroll.ts). Same architectural pattern as CrisisAccess and
// LevelUpOverlay: mounted once at the app root (app/_layout.tsx) so it runs
// on every screen with no per-screen wiring, renders nothing itself.
// ----------------------------------------------------------------------------
// Ticks once immediately and then once a minute while the app is in the
// foreground; stops the interval the instant the app backgrounds so it never
// runs (or drains battery) while the phone is asleep or Équilibre isn't the
// active app.
// ============================================================================

import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { tickDoomscrollClock } from './doomscroll';

export function DoomscrollGuard() {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    function start() {
      if (intervalRef.current) return;
      tickDoomscrollClock();
      intervalRef.current = setInterval(() => tickDoomscrollClock(), 60 * 1000);
    }
    function stop() {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }
    function onChange(state: AppStateStatus) {
      if (state === 'active') start(); else stop();
    }
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', onChange);
    return () => { stop(); sub.remove(); };
  }, []);

  return null;
}
