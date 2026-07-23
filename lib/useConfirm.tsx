// ============================================================================
// lib/useConfirm.tsx — a themed, cross-platform replacement for Alert.alert.
// ----------------------------------------------------------------------------
// On native this is a zero-risk passthrough to the real Alert.alert (exact
// same behavior as before). On web it's needed because react-native-web maps
// Alert.alert to window.alert()/window.confirm() — which only has room for
// one or two outcomes with fixed "OK"/"Cancel" labels. Any call site with 3+
// buttons (e.g. "Cancel / Take photo / Choose from library") silently loses
// choices there; even 2-button calls lose their custom button text and
// destructive styling. Same hook shape as usePrompt/useFeedback: call
// confirm(...) to open it, render <Confirm/> once near the top of the screen.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { Alert, Modal, View, StyleSheet, Platform } from 'react-native';
import { useTheme } from './ThemeProvider';
import { Text, Button } from './ui';
import { CrisisAccess } from './CrisisAccess';

export interface ConfirmButton {
  text: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
}

interface ConfirmState {
  title: string;
  message?: string;
  buttons: ConfirmButton[];
}

export function useConfirm() {
  const [state, setState] = useState<ConfirmState | null>(null);

  // Signature mirrors Alert.alert(title, message, buttons) exactly, so
  // existing call sites only need their import changed, not their shape.
  const confirm = useCallback((
    title: string,
    message: string | undefined,
    buttons: ConfirmButton[],
  ) => {
    if (Platform.OS !== 'web') {
      Alert.alert(title, message, buttons);
      return;
    }
    setState({ title, message, buttons });
  }, []);

  const press = useCallback((b: ConfirmButton) => {
    setState(null);
    b.onPress?.();
  }, []);

  const dismiss = useCallback(() => {
    const cancelBtn = state?.buttons.find((b) => b.style === 'cancel');
    setState(null);
    cancelBtn?.onPress?.();
  }, [state]);

  const Confirm = useCallback(() => {
    const { palette } = useTheme();
    if (!state) return null;
    return (
      <Modal transparent visible animationType="fade" onRequestClose={dismiss}>
        <View style={styles.overlay}>
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ fontWeight: '700', fontSize: 16.5, color: palette.text }}>{state.title}</Text>
            {state.message && (
              <Text variant="muted" style={{ marginTop: 6, fontSize: 13.5, lineHeight: 19 }}>{state.message}</Text>
            )}
            <View style={styles.buttons}>
              {state.buttons.map((b, i) => {
                // A plain 2-choice confirm (Cancel + one action) gets a
                // filled primary button for the action — standard confirm-
                // dialog hierarchy. A 3+ choice action sheet (e.g. "Cancel /
                // Take photo / Choose from library") has no single "primary"
                // among its non-cancel options, so those all render as equal
                // ghost rows instead of a stack of competing filled buttons.
                const isPrimary = b.style !== 'cancel' && b.style !== 'destructive' && state.buttons.length <= 2;
                return (
                  <Button
                    key={i}
                    title={b.text}
                    variant={isPrimary ? 'primary' : 'ghost'}
                    danger={b.style === 'destructive'}
                    onPress={() => press(b)}
                    style={{ marginVertical: 0 }}
                  />
                );
              })}
            </View>
          </View>
        </View>
        <CrisisAccess />
      </Modal>
    );
  }, [state, press, dismiss]);

  return { confirm, Confirm };
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26,14,20,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  buttons: { gap: 10, marginTop: 16 },
});
