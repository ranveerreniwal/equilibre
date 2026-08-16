// ============================================================================
// lib/ui.tsx — shared, theme-aware UI primitives.
// ----------------------------------------------------------------------------
// Button, Input (with the Show/Hide password toggle from the spec), and themed
// Text. Built once here so every screen inherits the dark-mode + hot-pink
// treatment automatically. The password toggle swaps secureTextEntry WITHOUT
// clearing the field (the spec's "without wiping keystrokes" requirement) —
// React state holds the value independently of the mask.
// ============================================================================

import React, { forwardRef, useEffect, useRef, useState } from 'react';
import {
  Text as RNText,
  TextInput,
  Pressable,
  View,
  Animated,
  Easing,
  ActivityIndicator,
  StyleSheet,
  TextProps,
  TextInputProps,
  ViewStyle,
  Switch as RNSwitch,
  SwitchProps,
  Platform,
} from 'react-native';
import { useTheme } from './ThemeProvider';
import { radius, colors, typography } from './theme';
import { Icon, IconName } from './icons';
import { MiniRing } from './BalanceRing';
import { haptics } from './haptics';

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
  const base: any = { color, fontFamily: typography.sans };
  if (variant === 'title') { base.fontSize = 24; base.fontFamily = typography.serifSemiBold; }
  if (variant === 'label') { base.fontSize = 11; base.textTransform = 'uppercase'; base.letterSpacing = 0.5; base.fontFamily = typography.mono; }
  return <RNText style={[base, style]} {...rest} />;
}

// ----------------------------------------------------------------------------
// usePressScale — the scale-down/spring-back feel Button (below) uses,
// factored out so custom-styled Pressables elsewhere in the app (list rows,
// cards, anything that can't adopt Button's fixed visual style) can opt into
// the identical motion instead of every screen re-deriving its own Animated
// wiring. Usage:
//   const { scale, onPressIn, onPressOut } = usePressScale();
//   <Pressable onPressIn={onPressIn} onPressOut={onPressOut} ...>
//     <Animated.View style={[yourStyle, { transform: [{ scale }] }]}>...
// ----------------------------------------------------------------------------
export function usePressScale() {
  const scale = useRef(new Animated.Value(1)).current;
  const onPressIn = () => Animated.timing(scale, { toValue: 0.96, duration: 80, useNativeDriver: true }).start();
  const onPressOut = () => Animated.spring(scale, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }).start();
  return { scale, onPressIn, onPressOut };
}

// ----------------------------------------------------------------------------
// Button — primary (accent fill) or ghost (outlined). Shows a spinner when
// loading and disables itself so double-taps can't fire twice.
// ----------------------------------------------------------------------------
export function Button(props: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'dark';
  size?: 'md' | 'sm';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  danger?: boolean; // ghost-only: red text/border for a destructive choice
  // Every screen used to hand-guess a pixel width for anything that wasn't a
  // full-width form submit — 20 different one-off numbers across the app,
  // none matching (a "Rename" button 100px wide, a "See all badges" button
  // 150px wide, etc.), each either too tight or leaving an awkward dead gap.
  // fullWidth=false makes the button hug its own title/icon instead: one
  // real sizing rule everywhere, not a fresh guess per screen. Pair two of
  // them with style={{flex:1}} each for an even split row (already this
  // app's convention for action pairs — see tobacco.tsx's free-day buttons).
  fullWidth?: boolean;
  style?: ViewStyle;
}) {
  const { palette } = useTheme();
  const { title, onPress, variant = 'primary', size = 'md', icon, loading, disabled, danger, fullWidth = true, style } = props;
  const isPrimary = variant === 'primary';
  const isDark = variant === 'dark';
  const isDisabled = disabled || loading;
  const sm = size === 'sm';

  const bg = isDark ? colors.ink : isPrimary ? palette.accent : palette.surface;
  const border = isDark ? colors.ink : isPrimary ? palette.accent : danger ? palette.danger : palette.border;
  const textColor = isDark || isPrimary ? palette.accentInk : danger ? palette.danger : palette.text;

  // Beta feedback ("could use more animation"): the opacity dip on press was
  // the only motion Button ever had. A real scale-down/spring-back is
  // Button's one shared home in lib/ui.tsx, so this reaches every button in
  // the app at once — same house style as LevelUpOverlay/useFeedback (plain
  // Animated, useNativeDriver, no new dependency). Extracted into
  // usePressScale() (below) so custom-styled Pressables elsewhere in the app
  // — list rows, cards, anything that can't use this component's fixed
  // visual style — can opt into the identical feel without re-deriving it.
  const { scale, onPressIn, onPressOut } = usePressScale();

  return (
    <Pressable
      onPress={() => { haptics.tap(); onPress(); }}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      // On web, Pressable renders as a real <button> — the actual layout
      // box the browser sizes — with the render-prop child (below) as its
      // own nested element. Without a width here, that <button> shrinks to
      // its child's content size, and the child's own width:'100%' then
      // resolves against that already-shrunk box, collapsing every button
      // on every web page to its text width regardless of fullWidth.
      // Native Pressable has no equivalent box of its own, so this only
      // matters for web — confirmed live against the deployed site, where
      // "Sign in" rendered as a ~50px pill next to full-width inputs.
      //
      // The caller's own `style` prop (below) also needs to land HERE, not
      // just on the inner Animated.View it was merged into before — a
      // fullWidth={false} pair styled with style={{flex:1}} each (the
      // documented convention for an even-split row, e.g. tobacco.tsx's
      // free-day buttons) had flex:1 reaching only the inner child, which
      // has no effect on web: flex:1 sizes an element relative to its
      // *siblings in the row*, but the inner child's sibling is the outer
      // button's own alignSelf:'flex-start' box, already shrunk to content
      // and not itself a participant in the row's flex distribution. Both
      // buttons in a pair rendered content-width, shoved to opposite ends
      // of the row by the row's own `gap`, instead of splitting it evenly
      // — a real, site-wide bug (Tobacco/Alcohol/Vaping's free-day
      // buttons, Study's Start/Reset timers, and any other fullWidth=false
      // pair), found during a button alignment audit (Aug 2026).
      style={[fullWidth ? { width: '100%' } : { alignSelf: 'flex-start' }, style]}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.btn,
            sm && styles.btnSm,
            !fullWidth && styles.btnHug,
            {
              backgroundColor: bg,
              borderColor: border,
              opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
              transform: [{ scale }],
            },
            style,
          ]}
        >
          {loading ? (
            <ActivityIndicator color={textColor} />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {icon && <Icon name={icon} size={sm ? 15 : 17} color={textColor} strokeWidth={1.7} />}
              <RNText style={{ color: textColor, fontFamily: typography.sansBold, fontSize: sm ? 13.5 : 15 }}>{title}</RNText>
            </View>
          )}
        </Animated.View>
      )}
    </Pressable>
  );
}

// ----------------------------------------------------------------------------
// Input — themed text field. When `password` is set, renders a Show/Hide toggle
// that flips the mask without disturbing the value.
// ----------------------------------------------------------------------------
export const Input = forwardRef<TextInput, TextInputProps & { password?: boolean }>(
  function Input(props, ref) {
  const { palette } = useTheme();
  const { password, style, onFocus, onBlur, ...rest } = props;
  const [hidden, setHidden] = useState(true);
  // A small keyboard glyph fades in on the left the moment a field is
  // focused — a clearer "you can type now" cue than the bare border-color
  // change alone, especially the instant after a tap before any text shows.
  const [focused, setFocused] = useState(false);
  // `flex` has to land on THIS wrapper (the real flex child of a row, e.g.
  // conversational-journal.tsx's composer) not just the inner TextInput
  // below — otherwise the wrapper never shares row space, and the
  // TextInput's own width:'100%' (styles.input) has nothing real to
  // resolve against. Confirmed live: typing a realistic-length message
  // into a flex:1 Input next to a Send button grew the input to fill the
  // whole row and pushed Send completely off-screen, unreachable.
  const { flex } = (StyleSheet.flatten(style) || {}) as ViewStyle;

  return (
    <View style={{ position: 'relative', marginVertical: 6, alignSelf: 'stretch', flex }}>
      {focused && (
        <View style={styles.typeIcon} pointerEvents="none">
          <Icon name="keyboard" size={16} color={palette.accent} />
        </View>
      )}
      <TextInput
        ref={ref}
        {...rest}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        secureTextEntry={password ? hidden : false}
        placeholderTextColor={palette.textMuted}
        style={[
          styles.input,
          {
            backgroundColor: palette.surface,
            borderColor: focused ? palette.accent : palette.border,
            color: palette.text,
            fontFamily: typography.sans,
            paddingLeft: 36,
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
          accessibilityRole="button"
          accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
        >
          <RNText style={{ color: palette.accent, fontWeight: '600', fontSize: 12 }}>
            {hidden ? 'Show' : 'Hide'}
          </RNText>
        </Pressable>
      )}
    </View>
  );
});

// ----------------------------------------------------------------------------
// ErrorText / InfoText — consistent inline feedback.
// ----------------------------------------------------------------------------
export function ErrorText({ children }: { children?: string }) {
  const { palette } = useTheme();
  if (!children) return null;
  return <RNText style={{ color: palette.danger, fontSize: 13, marginTop: 4 }}>{children}</RNText>;
}

// ----------------------------------------------------------------------------
// Card — the base surface. variant 'tint' = theme-tinted, 'dark' = the fixed
// near-black accent card from ORIGINAL.html (stays dark regardless of the
// app's own light/dark toggle — it's a deliberate high-contrast accent, not a
// theme surface). Dark-card children should set their own text color to
// palette.accentInk-on-ink, i.e. white / colors.pink, since Card only sets
// the surface.
// ----------------------------------------------------------------------------
export function Card({
  variant = 'default',
  style,
  children,
}: {
  variant?: 'default' | 'tint' | 'dark';
  style?: ViewStyle;
  children?: React.ReactNode;
}) {
  const { palette } = useTheme();
  const variantStyle: ViewStyle =
    variant === 'dark'
      ? { backgroundColor: colors.ink, borderWidth: 0 }
      : variant === 'tint'
      ? { backgroundColor: palette.surfaceAlt, borderColor: palette.border, borderWidth: 1 }
      : { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1 };
  return <View style={[styles.card, variantStyle, style]}>{children}</View>;
}

// ----------------------------------------------------------------------------
// SectionLabel / Mini — the mono, uppercase, mauve micro-labels used
// everywhere in ORIGINAL.html ("Your focus areas", "12:04pm", etc).
// ----------------------------------------------------------------------------
export function SectionLabel({ children, style }: { children?: React.ReactNode; style?: ViewStyle }) {
  const { palette } = useTheme();
  return (
    <RNText style={[styles.sectionLabel, { color: palette.textMuted }, style]} numberOfLines={1}>
      {children}
    </RNText>
  );
}

export function Mini({ children, style, color }: { children?: React.ReactNode; style?: any; color?: string }) {
  const { palette } = useTheme();
  return <RNText style={[styles.mini, { color: palette.textMuted }, color ? { color } : null, style]}>{children}</RNText>;
}

// ----------------------------------------------------------------------------
// AnimatedNumber — counts up/down to a new value instead of snapping,
// wherever a tracker's headline stat changes (days free, money saved, ...).
// Feeds into BigNum/StatBox's `value` prop (both take React.ReactNode
// already, so this composes without changing either's API).
//
// Never animates on first mount — same house convention Tile's progress-ring
// pulse and CheckItem's checkmark pop already use (see lib/ui.tsx's Tile):
// a screen opening for the first time shouldn't count up from 0, only a
// genuine live change while you're looking at it should animate.
// ----------------------------------------------------------------------------
export function AnimatedNumber({
  value,
  formatter,
  duration = 700,
  style,
}: {
  value: number;
  formatter?: (n: number) => string;
  duration?: number;
  style?: TextProps['style'];
}) {
  const anim = useRef(new Animated.Value(value)).current;
  const [display, setDisplay] = useState(value);
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (value === display) return;
    const id = anim.addListener(({ value: v }) => setDisplay(Math.round(v)));
    Animated.timing(anim, {
      toValue: value,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // driving JS-rendered text content, can't use the native driver
    }).start();
    return () => anim.removeListener(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const rounded = Math.round(display);
  return <RNText style={style}>{formatter ? formatter(rounded) : rounded.toLocaleString()}</RNText>;
}

// ----------------------------------------------------------------------------
// BigNum — the big Fraunces stat number ("11 days", "₹1.2k saved").
// ----------------------------------------------------------------------------
export function BigNum({
  value,
  unit,
  size = 44,
  color,
}: {
  value: React.ReactNode;
  unit?: string;
  size?: number;
  color?: string;
}) {
  const { palette } = useTheme();
  return (
    <RNText style={{ fontFamily: typography.serifSemiBold, fontSize: size, color: color ?? palette.accent }}>
      {value}
      {unit ? <RNText style={{ fontSize: size * 0.36, color: palette.textMuted, fontWeight: '500' }}> {unit}</RNText> : null}
    </RNText>
  );
}

// ----------------------------------------------------------------------------
// Avatar — the rose circular initial badge.
// ----------------------------------------------------------------------------
export function Avatar({
  initial,
  emoji,
  size = 42,
  onPress,
  goldFrame,
}: {
  initial: string;
  emoji?: string; // Petals-shop avatar override (lib/rewards.ts avatar_fox/avatar_owl)
  size?: number;
  onPress?: () => void;
  goldFrame?: boolean;
}) {
  const content = (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.rose,
        alignItems: 'center',
        justifyContent: 'center',
        ...(goldFrame ? { borderWidth: 3, borderColor: colors.gold } : null),
      }}
    >
      {emoji ? (
        <RNText style={{ fontSize: size * 0.55 }}>{emoji}</RNText>
      ) : (
        <RNText style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initial}</RNText>
      )}
    </View>
  );
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Open your profile">{content}</Pressable> : content;
}

// ----------------------------------------------------------------------------
// Tile — a focus-area tile on Home (colored logo chip, name, sub, progress
// bar). `wide` spans the full grid row (Technology in ORIGINAL.html).
// ----------------------------------------------------------------------------
export function Tile({
  icon,
  color,
  name,
  sub,
  progress,
  onPress,
  wide,
}: {
  icon: IconName;
  color: string;
  name: string;
  sub: string;
  progress: number;
  onPress: () => void;
  wide?: boolean;
}) {
  const { palette } = useTheme();
  // Beta feedback ("could use more animation"): a focus-area tile's progress
  // updating on Home used to just snap to the new value with no signal that
  // anything happened. Pulses just the ring badge (not the whole Pressable,
  // which already has its own static press-scale above) on a live progress
  // change — never on first mount, via prevProgress.
  const pulse = useRef(new Animated.Value(1)).current;
  const prevProgress = useRef(progress);
  useEffect(() => {
    if (progress !== prevProgress.current) {
      pulse.setValue(1);
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.18, duration: 140, useNativeDriver: true }),
        Animated.spring(pulse, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }),
      ]).start();
    }
    prevProgress.current = progress;
  }, [progress, pulse]);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: palette.surface, borderColor: palette.border },
        wide ? { flexBasis: '100%' } : { flexBasis: '48%' },
        pressed && { transform: [{ scale: 0.97 }] },
      ]}
    >
      <Animated.View style={[styles.ringBadge, { transform: [{ scale: pulse }] }]}>
        <MiniRing size={30} pct={progress} color={color} trackColor={palette.border} />
        <RNText style={[styles.ringBadgeLabel, { color: palette.textMuted }]}>{Math.round(Math.max(0, Math.min(100, progress)))}</RNText>
      </Animated.View>
      <View style={[styles.catLogo, { backgroundColor: color }]}>
        <Icon name={icon} size={19} color="#fff" />
      </View>
      <RNText style={{ fontSize: 14, fontWeight: '700', color: palette.text, marginTop: 8 }}>{name}</RNText>
      <Mini style={{ marginTop: 2 }}>{sub}</Mini>
      <View style={[styles.tbar, { backgroundColor: palette.surfaceAlt }]}>
        <View style={[styles.tbarFill, { width: `${Math.max(0, Math.min(100, progress))}%`, backgroundColor: color }]} />
      </View>
    </Pressable>
  );
}

// ----------------------------------------------------------------------------
// Pill — the rounded chip used for trigger locations, coping tools, timer
// presets, etc.
// ----------------------------------------------------------------------------
export function Pill({
  label,
  icon,
  active,
  locked,
  disabled,
  onPress,
}: {
  label: string;
  icon?: IconName;
  active?: boolean;
  locked?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}) {
  const { palette } = useTheme();
  const fg = active ? palette.accentInk : palette.accent;
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      // paddingVertical:8 alone gives ~32pt visual height -- hitSlop brings
      // the effective tap target up to the 44pt minimum, same reasoning as
      // BackButton/CheckItem's checkbox elsewhere in this file.
      hitSlop={7}
      accessibilityRole="button"
      accessibilityLabel={locked ? `${label}, locked` : label}
      accessibilityState={{ disabled: !!disabled, selected: !!active }}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: active ? palette.accent : palette.surfaceAlt },
        (locked || disabled) && { opacity: locked ? 0.55 : 0.4 },
        pressed && !disabled && { transform: [{ scale: 0.94 }] },
      ]}
    >
      {icon && <Icon name={icon} size={13} color={fg} strokeWidth={1.7} />}
      {/* Pill is fed genuinely unbounded free text in a couple of places
          (trigger-location names, renamed pet species) -- numberOfLines +
          maxWidth keep one long label from ballooning the whole row. */}
      <RNText
        numberOfLines={1}
        ellipsizeMode="tail"
        style={{ color: fg, fontFamily: typography.sansBold, fontSize: 12, marginLeft: icon ? 6 : 0, maxWidth: 220 }}
      >
        {label}
      </RNText>
    </Pressable>
  );
}

// ----------------------------------------------------------------------------
// CheckItem — a checkbox row (Today's challenges, study goals). `photoIcon`
// swaps the trailing delete "×" for a camera button (photo-verified goals).
// ----------------------------------------------------------------------------
export function CheckItem({
  label,
  subLabel,
  done,
  onToggle,
  onDelete,
  rightSlot,
}: {
  label: string;
  subLabel?: React.ReactNode;
  done: boolean;
  onToggle: () => void;
  onDelete?: () => void;
  rightSlot?: React.ReactNode;
}) {
  const { palette } = useTheme();
  // Beta feedback ("could use more animation"): the checkmark used to just
  // appear instantly when `done` flipped true — no feedback that a tap
  // landed. Only pops on a live false->true transition (tracked via
  // wasDone), never on mount for a challenge that was already done when
  // this row first rendered, matching Button's shared house style.
  const pop = useRef(new Animated.Value(done ? 1 : 0)).current;
  const wasDone = useRef(done);
  useEffect(() => {
    if (done && !wasDone.current) {
      pop.setValue(0);
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
    } else {
      pop.setValue(done ? 1 : 0);
    }
    wasDone.current = done;
  }, [done, pop]);

  return (
    <View style={[styles.checkItem, { borderBottomColor: palette.border }]}>
      <Pressable
        onPress={onToggle}
        hitSlop={9}
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked: done }}
        style={[
          styles.checkBox,
          { borderColor: colors.pink },
          done && { backgroundColor: colors.good, borderColor: colors.good },
        ]}
      >
        {done && (
          <Animated.View style={{ transform: [{ scale: pop }] }}>
            <Icon name="check-sm" size={13} color="#fff" strokeWidth={2.2} />
          </Animated.View>
        )}
      </Pressable>
      <Pressable onPress={onToggle} style={{ flex: 1 }}>
        <RNText
          style={[
            { fontSize: 14.5, fontWeight: '600', color: palette.text, lineHeight: 19 },
            done && { color: palette.textMuted, textDecorationLine: 'line-through' },
          ]}
        >
          {label}
        </RNText>
        {subLabel}
      </Pressable>
      {rightSlot}
      {onDelete && (
        <Pressable onPress={onDelete} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Delete ${label}`}>
          <RNText style={{ color: palette.textMuted, fontSize: 20, paddingHorizontal: 4 }}>×</RNText>
        </Pressable>
      )}
    </View>
  );
}

// ----------------------------------------------------------------------------
// Switch — every toggle in the app (settings.tsx, family.tsx, profile.tsx)
// duplicated the same trackColor/thumbColor styling with no haptic feedback
// on toggle, unlike Button's tap. One shared wrapper fixes both at once.
// ----------------------------------------------------------------------------
export function Switch(props: SwitchProps) {
  const { palette } = useTheme();
  const { onValueChange, ...rest } = props;
  return (
    <RNSwitch
      {...rest}
      onValueChange={(v) => { haptics.selection(); onValueChange?.(v); }}
      trackColor={{ true: palette.accent, false: palette.border }}
      thumbColor={Platform.OS === 'android' ? palette.surface : undefined}
    />
  );
}

// ----------------------------------------------------------------------------
// BackButton — the circular "‹" used in every sub-screen's header row
// (ORIGINAL.html's .back / .sec-row pattern).
// ----------------------------------------------------------------------------
export function BackButton({ onPress }: { onPress: () => void }) {
  const { palette } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={({ pressed }) => [
        styles.backBtn,
        { backgroundColor: pressed ? palette.surfaceAlt : palette.surface, borderColor: palette.border },
      ]}
    >
      <RNText style={{ fontSize: 20, color: palette.text, lineHeight: 22 }}>‹</RNText>
    </Pressable>
  );
}

// ----------------------------------------------------------------------------
// StatBox — one cell of a stat-row (three stats side by side).
// ----------------------------------------------------------------------------
export function StatBox({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  const { palette } = useTheme();
  return (
    <Card style={{ flex: 1, alignItems: 'center', paddingVertical: 16, paddingHorizontal: 10, marginBottom: 0 }}>
      <Mini>{label}</Mini>
      <RNText style={{ fontFamily: typography.serifSemiBold, fontSize: 26, color: palette.accent, marginTop: 4 }}>
        {value}
      </RNText>
      {sub ? <Mini style={{ marginTop: 2 }}>{sub}</Mini> : null}
    </Card>
  );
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
  btnSm: {
    paddingVertical: 12,
    borderRadius: 13,
  },
  // alignSelf:'flex-start' matters whenever the parent doesn't already
  // constrain width itself (a plain column View defaults to
  // alignItems:'stretch', which would otherwise silently pull this right
  // back to full width) — harmless in a flexDirection:'row' parent, where
  // the row's main axis already governs sizing. A genuinely centered lone
  // button (e.g. AppLockGate's PIN screen) overrides this with its own
  // explicit alignSelf:'center'.
  btnHug: {
    width: undefined,
    alignSelf: 'flex-start',
    paddingHorizontal: 20,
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
  typeIcon: {
    position: 'absolute',
    left: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    zIndex: 1,
  },
  card: {
    borderRadius: radius.lg,
    padding: 20,
    marginBottom: 14,
  },
  sectionLabel: {
    fontSize: 11,
    color: colors.mauve,
    fontFamily: typography.mono,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: 20,
    marginBottom: 10,
  },
  mini: {
    fontSize: 11,
    color: colors.mauve,
    fontFamily: typography.mono,
  },
  tile: {
    borderWidth: 1,
    borderRadius: radius.lg - 2,
    padding: 16,
  },
  ringBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringBadgeLabel: {
    position: 'absolute',
    top: 10,
    left: 0,
    right: 0,
    textAlign: 'center',
    fontSize: 8,
    fontFamily: typography.mono,
  },
  catLogo: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tbar: {
    height: 5,
    backgroundColor: colors.blush,
    borderRadius: 5,
    marginTop: 12,
    overflow: 'hidden',
  },
  tbarFill: {
    height: '100%',
    backgroundColor: colors.rose,
    borderRadius: 5,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    marginRight: 6,
    marginBottom: 8,
  },
  checkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  checkBox: {
    width: 26,
    height: 26,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
