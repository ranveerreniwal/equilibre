// ============================================================================
// lib/OfflineBanner.tsx — mounted once at the app root (app/_layout.tsx),
// same pattern as CrisisAccess/LevelUpOverlay/DoomscrollGuard: renders on
// every screen with no per-screen wiring. Shows a quiet top banner the
// instant lib/offlineStatus.ts detects a network-layer failure, and hides
// itself the instant a request succeeds again — no manual dismiss needed.
//
// Also the one place that surfaces lib/offlineQueue.ts's sync outcomes —
// queued check-ins/journal entries/challenge completions have no dedicated
// per-screen UI (the screen that queued them is usually long gone by the
// time a sync actually happens), so this banner is repurposed for a few
// extra seconds after reconnecting to report what synced or, rarer, what
// couldn't.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from './ThemeProvider';
import { Text } from './ui';
import { isOffline, onOfflineChange } from './offlineStatus';
import { pendingCount, onQueueChange, onSyncSuccess, onSyncFailure, QueuedItem } from './offlineQueue';

const ITEM_LABEL: Record<QueuedItem['type'], string> = {
  checkin: 'check-in',
  journal: 'journal entry',
  challenge: 'challenge',
};

export function OfflineBanner() {
  const { palette } = useTheme();
  const [offline, setOffline] = useState(isOffline());
  const [pending, setPending] = useState(0);
  // A transient message (sync success/failure) shown for a few seconds even
  // while back online, when the persistent offline banner itself isn't
  // showing — auto-clears itself, no dismiss control needed.
  const [transient, setTransient] = useState<{ text: string; danger: boolean } | null>(null);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => onOfflineChange(setOffline), []);
  useEffect(() => {
    pendingCount().then(setPending);
    return onQueueChange((q) => setPending(q.length));
  }, []);

  useEffect(() => {
    function showTransient(text: string, danger: boolean) {
      if (clearTimer.current) clearTimeout(clearTimer.current);
      setTransient({ text, danger });
      clearTimer.current = setTimeout(() => setTransient(null), 4000);
    }
    const offSuccess = onSyncSuccess((item) => showTransient(`Your ${ITEM_LABEL[item.type]} synced.`, false));
    const offFailure = onSyncFailure((item, error) =>
      showTransient(`Couldn't sync your ${ITEM_LABEL[item.type]} — ${error}`, true),
    );
    return () => {
      offSuccess();
      offFailure();
      if (clearTimer.current) clearTimeout(clearTimer.current);
    };
  }, []);

  if (!offline && !transient) return null;

  const text = offline
    ? pending > 0
      ? `You're offline — ${pending} ${pending === 1 ? 'thing' : 'things'} will sync automatically once you're back online.`
      : "You're offline — anything that saves to your account (XP, streaks, journal, community) will resume once you're back online."
    : transient!.text;
  const danger = offline || transient!.danger;

  return (
    <View style={[styles.banner, { backgroundColor: danger ? palette.danger : palette.good }]} pointerEvents="none">
      <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700', textAlign: 'center' }}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 50,
    paddingBottom: 10,
    paddingHorizontal: 20,
    zIndex: 200,
  },
});
