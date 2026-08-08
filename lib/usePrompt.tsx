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
import { Modal, View, StyleSheet, KeyboardAvoidingView, Platform, Text as RNText, Pressable } from 'react-native';
import { useTheme } from './ThemeProvider';
import { Text, Input } from './ui';
import { typography } from './theme';
import { haptics } from './haptics';
import { CrisisAccess } from './CrisisAccess';

// lib/ui.tsx's shared <Button> renders with an invisible title specifically
// when mounted inside this file's <Modal> — confirmed on-device (Cancel/OK
// both showed correct accessibilityLabel, correct pill background/border,
// and even a literal color-hex debug string appended to the title all
// failed to paint, while a structurally-identical hand-rolled Pressable
// right next to them, including two side by side, rendered fine every
// time). Every other candidate (Animated.View vs plain View, native vs JS
// driver, single vs paired instance, Metro/Fast-Refresh staleness via a
// full terminate+relaunch) was ruled out live; the one remaining
// difference is Button itself as a cross-module component in this Modal
// specifically. Rather than keep chasing an unreproduced-elsewhere RN/
// Hermes edge case, this is the same button visually, built from the
// proven-working shape, scoped to just this file's two call sites.
function PromptButton({ title, variant = 'primary', onPress }: { title: string; variant?: 'primary' | 'ghost'; onPress: () => void }) {
  const { palette } = useTheme();
  const isPrimary = variant === 'primary';
  const bg = isPrimary ? palette.accent : palette.surface;
  const border = isPrimary ? palette.accent : palette.border;
  const textColor = isPrimary ? palette.accentInk : palette.text;
  return (
    <Pressable
      onPress={() => { haptics.tap(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={{ flex: 1 }}
    >
      {({ pressed }) => (
        <View style={{ backgroundColor: bg, borderColor: border, borderWidth: 1.5, borderRadius: 16, paddingVertical: 15, opacity: pressed ? 0.85 : 1 }}>
          <RNText style={{ color: textColor, fontFamily: typography.sansBold, fontSize: 15, textAlign: 'center' }}>{title}</RNText>
        </View>
      )}
    </Pressable>
  );
}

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
              <PromptButton title="Cancel" variant="ghost" onPress={cancel} />
              <PromptButton title="OK" onPress={submit} />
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
