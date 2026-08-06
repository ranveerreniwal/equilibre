// ============================================================================
// lib/AppLockGate.tsx — mounted once at the app root (app/_layout.tsx), same
// pattern as CrisisAccess/LevelUpOverlay/CamouflageOverlay. Blocks the whole
// app behind a PIN entry screen on cold launch and every time the app
// returns from the background, but only if lib/appLock.ts's PIN lock has
// actually been turned on in Settings (off by default).
// ----------------------------------------------------------------------------
// Entering the real PIN unlocks normally. Entering the separate decoy PIN
// (if one was set) unlocks too, but flips lib/decoyMode.ts's flag on for the
// rest of this session — see that file and Journal/Community's own comments
// for exactly what that does and doesn't hide.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { View, AppState, AppStateStatus, StyleSheet } from 'react-native';
import { useTheme } from './ThemeProvider';
import { Text, Input, Button } from './ui';
import { isAppLockEnabled, verifyPin } from './appLock';
import { setDecoyMode } from './decoyMode';

export function AppLockGate() {
  const { palette } = useTheme();
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const unlockedRef = useRef(false);

  useEffect(() => {
    async function checkLock() {
      const enabled = await isAppLockEnabled();
      if (enabled && !unlockedRef.current) setLocked(true);
    }
    checkLock();
    function onChange(state: AppStateStatus) {
      if (state === 'active') checkLock();
      else if (state === 'background') unlockedRef.current = false;
    }
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, []);

  async function submit() {
    if (!pin || busy) return;
    setBusy(true);
    const result = await verifyPin(pin);
    setBusy(false);
    if (result === 'wrong') {
      setError('Incorrect PIN');
      return;
    }
    setDecoyMode(result === 'decoy');
    unlockedRef.current = true;
    setLocked(false);
    setPin('');
    setError('');
  }

  if (!locked) return null;

  return (
    <View style={[styles.overlay, { backgroundColor: palette.bg }]}>
      <Text variant="title" style={{ marginBottom: 24 }}>Enter PIN</Text>
      <Input
        placeholder="PIN"
        value={pin}
        onChangeText={(t) => { setPin(t); setError(''); }}
        keyboardType="number-pad"
        password
        maxLength={8}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={submit}
        style={{ width: 200, textAlign: 'center' }}
      />
      {!!error && <Text style={{ color: palette.danger, marginTop: 8, fontSize: 13 }}>{error}</Text>}
      <Button title="Unlock" fullWidth={false} onPress={submit} loading={busy} style={{ marginTop: 16, alignSelf: 'center' }} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2000,
  },
});
