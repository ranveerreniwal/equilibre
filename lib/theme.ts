// ============================================================================
// lib/theme.ts — the color + type system for the whole app.
// ----------------------------------------------------------------------------
// Two palettes. Light keeps the original Équilibre cream/rose identity. Dark is
// the high-contrast spec: near-black surfaces, stark white/grey text (so
// nothing ever goes invisible), and Hot Pink (#FF69B4) as the single energized
// accent for interactive elements — focus rings, active toggles, primary
// actions.
//
// Consume via useTheme() (see ThemeProvider.tsx). Never hard-code hex in
// screens; pull from the theme so dark mode stays consistent everywhere.
// ============================================================================

export interface Palette {
  bg: string;          // app background
  surface: string;     // cards
  surfaceAlt: string;  // tinted cards
  border: string;
  text: string;        // primary text — must contrast bg strongly
  textMuted: string;   // secondary text — still readable, never invisible
  accent: string;      // primary interactive color
  accentInk: string;   // text/icon color that sits ON the accent
  good: string;
  danger: string;      // bans, errors (#EF4444 family)
}

export const light: Palette = {
  bg: '#FFF6FA',
  surface: '#FFFFFF',
  surfaceAlt: '#FFEAF2',
  border: 'rgba(26,14,20,0.09)',
  text: '#1A0E14',
  textMuted: '#9C5C77',
  accent: '#FF5C93',
  accentInk: '#FFFFFF',
  good: '#38B48B',
  danger: '#E0407A',
};

export const dark: Palette = {
  // Near-black, not pure #000, to avoid OLED smearing but keep max contrast.
  bg: '#0F0A0C',
  surface: '#1A1115',
  surfaceAlt: '#241017',
  border: 'rgba(255,255,255,0.12)',
  text: '#FFFFFF',        // stark white — the "black-out text fix"
  textMuted: '#E5B8CC',   // light rose-grey, stays clearly legible on dark
  accent: '#FF69B4',      // Hot Pink — the dark-mode signature accent
  accentInk: '#1A0E14',   // dark ink reads well on hot pink
  good: '#4ADE9A',
  danger: '#EF4444',      // the spec's red for ban banners
};

export const typography = {
  serif: 'Fraunces-Regular',           // headings
  serifMedium: 'Fraunces-Medium',
  serifSemiBold: 'Fraunces-SemiBold',
  sans: 'PlusJakartaSans-Regular',     // body
  sansMedium: 'PlusJakartaSans-Medium',
  sansSemiBold: 'PlusJakartaSans-SemiBold',
  sansBold: 'PlusJakartaSans-Bold',
  mono: 'IBMPlexMono-Regular',         // dates, small labels
  monoMedium: 'IBMPlexMono-Medium',
};

export const radius = { sm: 10, md: 16, lg: 22, pill: 999 };
export const space = (n: number) => n * 4; // 4pt spacing scale

// Fixed ORIGINAL.html brand colors — used for things that stay constant
// regardless of the light/dark toggle: dark accent cards, category logo
// chips, chart bars, badge rings. Screens should still pull bg/surface/text
// from useTheme(); reach for `colors` only when ORIGINAL.html hard-codes
// a specific hex rather than a theme-relative one.
export const colors = {
  white: '#FFFFFF',
  cream: '#FFF6FA',
  blush: '#FFEAF2',
  blushDeep: '#FFD9E8',
  pink: '#FF9EC1',
  rose: '#FF5C93',
  roseDeep: '#E0407A',
  ink: '#1A0E14',
  mauve: '#9C5C77',
  mauveSoft: '#C98BA5',
  good: '#38B48B',
  line: 'rgba(26,14,20,0.09)',
  // category logo chip colors, exactly as in ORIGINAL.html
  catTobacco: '#F2755B',
  catAlcohol: '#A78BFA',
  catMind: '#FF6FA0',
  catStudy: '#FFB648',
  catScreen: '#4FB6C4',
};
