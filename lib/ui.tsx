// ============================================================================
// lib/ui.tsx — shared, theme-aware UI primitives.
// ----------------------------------------------------------------------------
// Button, Input (with the Show/Hide password toggle from the spec), and themed
// Text. Built once here so every screen inherits the dark-mode + hot-pink
// treatment automatically. The password toggle swaps secureTextEntry WITHOUT
// clearing the field (the spec's "without wiping keystrokes" requirement) —
// React state holds the value independently of the mask.
// ============================================================================

import React, { useState } from 'react';
import {
  Text as RNText,
  TextInput,
  Pressable,
  View,
  ActivityIndicator,
  StyleSheet,
  TextProps,
  TextInputProps,
  ViewStyle,
} from 'react-native';
import { useTheme } from './ThemeProvider';
import { radius } from './theme';

// ----------------------------------------------------------------------------
// Text — themed by default, with a few semantic variants.
// ----------------------------------------------------------------------------
export function Text(
  props: TextProps & { variant?: 'body' | 'muted' | 'title' | 'label' },
) {
  const { palette } = useTheme();
  const { variant = 'body', style, ...rest } = props;
  const color =
    variant === 'muted' || variant === 'label' ? palette.textMuted : palette.text;
  const base: any = { color };
  if (variant === 'title') { base.fontSize = 24; base.fontWeight = '600'; }
  if (variant === 'label') { base.fontSize = 11; base.textTransform = 'uppercase'; base.letterSpacing = 0.5; }
  return <RNText style={[base, style]} {...rest} />;
}

// ----------------------------------------------------------------------------
// Button — primary (accent fill) or ghost (outlined). Shows a spinner when
// loading and disables itself so double-taps can't fire twice.
// ----------------------------------------------------------------------------
export function Button(props: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const { palette } = useTheme();
  const { title, onPress, variant = 'primary', loading, disabled, style } = props;
  const isPrimary = variant === 'primary';
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor: isPrimary ? palette.accent : palette.surface,
          borderColor: isPrimary ? palette.accent : palette.border,
          opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isPrimary ? palette.accentInk : palette.accent} />
      ) : (
        <RNText
          style={{
            color: isPrimary ? palette.accentInk : palette.text,
            fontWeight: '700',
            fontSize: 15,
          }}
        >
          {title}
        </RNText>
      )}
    </Pressable>
  );
}

// ----------------------------------------------------------------------------
// Input — themed text field. When `password` is set, renders a Show/Hide toggle
// that flips the mask without disturbing the value.
// ----------------------------------------------------------------------------
export function Input(
  props: TextInputProps & { password?: boolean },
) {
  const { palette } = useTheme();
  const { password, style, ...rest } = props;
  const [hidden, setHidden] = useState(true);

  return (
    <View style={{ position: 'relative', marginVertical: 6 }}>
      <TextInput
        {...rest}
        secureTextEntry={password ? hidden : false}
        placeholderTextColor={palette.textMuted}
        style={[
          styles.input,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            color: palette.text,
            paddingRight: password ? 64 : 14,
          },
          style,
        ]}
      />
      {password && (
        <Pressable
          onPress={() => setHidden((h) => !h)}
          style={styles.pwToggle}
          hitSlop={8}
        >
          <RNText style={{ color: palette.accent, fontWeight: '600', fontSize: 12 }}>
            {hidden ? 'Show' : 'Hide'}
          </RNText>
        </Pressable>
      )}
    </View>
  );
}

// ----------------------------------------------------------------------------
// ErrorText / InfoText — consistent inline feedback.
// ----------------------------------------------------------------------------
export function ErrorText({ children }: { children?: string }) {
  const { palette } = useTheme();
  if (!children) return null;
  return <RNText style={{ color: palette.danger, fontSize: 13, marginTop: 4 }}>{children}</RNText>;
}

const styles = StyleSheet.create({
  btn: {
    width: '100%',
    paddingVertical: 15,
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 6,
  },
  input: {
    width: '100%',
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  pwToggle: {
    position: 'absolute',
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
});
