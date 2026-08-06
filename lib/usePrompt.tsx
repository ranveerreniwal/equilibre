// ============================================================================
// lib/usePrompt.tsx — a themed, cross-platform replacement for Alert.prompt.
// ----------------------------------------------------------------------------
// Alert.prompt is iOS-only in React Native. On Android it exists (so
// `Alert.prompt?.(...)` doesn't throw) but silently does nothing when
// called — no dialog, no callback, no error. Every screen that used it
// (edit name, add a trigger location, log screen time, etc.) was completely
// broken on Android with zero user-facing signal that anything failed.
//
// Same hook shape as useFeedback: call prompt(...) to open it, render
// <Prompt/> once near the top of the screen. The callback signature matches
// Alert.prompt's exactly (text is undefined on cancel) so existing call
// sites' `if (!text?.trim()) return;` logic works unchanged.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { Modal, View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme } from './ThemeProvider';
import { Text, Button, Input } from './ui';
import { CrisisAccess } from './CrisisAccess';

type KeyboardType = 'default' | 'number-pad' | 'phone-pad';

interface PromptState {
  title: string;
  message?: string;
  onSubmit: (text: string | undefined) => void;
  keyboardType: KeyboardType;
  secure: boolean;
}

export function usePrompt() {
  const [state, setState] = useState<PromptState | null>(null);
  const [value, setValue] = useState('');

  // Signature mirrors Alert.prompt(title, message, callback, 'plain-text',
  // defaultValue, keyboardType) — 'secure-text' is this app's own addition
  // (Alert.prompt supports it too, on iOS) for password re-entry, masking
  // the input the same way lib/ui.tsx's Input does everywhere else.
  const prompt = useCallback((
    title: string,
    message: string | undefined,
    onSubmit: (text: string | undefined) => void,
    inputType?: 'plain-text' | 'secure-text',
    defaultValue: string = '',
    keyboardType: KeyboardType = 'default',
  ) => {
    setValue(defaultValue);
    setState({ title, message, onSubmit, keyboardType, secure: inputType === 'secure-text' });
  }, []);

  const cancel = useCallback(() => {
    state?.onSubmit(undefined);
    setState(null);
  }, [state]);

  const submit = useCallback(() => {
    state?.onSubmit(value);
    setState(null);
  }, [state, value]);

  const Prompt = useCallback(() => {
    const { palette } = useTheme();
    if (!state) return null;
    return (
      <Modal transparent visible animationType="fade" onRequestClose={cancel}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.overlay}
        >
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ fontWeight: '700', fontSize: 16.5, color: palette.text }}>{state.title}</Text>
            {state.message && (
              <Text variant="muted" style={{ marginTop: 6, fontSize: 13.5 }}>{state.message}</Text>
            )}
            <Input
              autoFocus
              password={state.secure}
              value={value}
              onChangeText={setValue}
              keyboardType={state.keyboardType}
              onSubmitEditing={submit}
              returnKeyType="done"
              style={{ marginTop: 14 }}
            />
            <View style={styles.row}>
              <Button title="Cancel" variant="ghost" fullWidth={false} onPress={cancel} style={{ flex: 1 }} />
              <Button title="OK" fullWidth={false} onPress={submit} style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
        <CrisisAccess />
      </Modal>
    );
  }, [state, value, cancel, submit]);

  return { prompt, Prompt };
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
  row: { flexDirection: 'row', gap: 10, marginTop: 16 },
});
