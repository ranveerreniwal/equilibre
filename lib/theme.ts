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

// Petals-shop themes (ORIGINAL.html: "Sunset Theme" 500, "Midnight Theme"
// 900). Purchasable, not free — gated in ThemeProvider by inventory
// ownership, same pattern as pet accessories.
export const sunset: Palette = {
  bg: '#FFF3E6',
  surface: '#FFFFFF',
  surfaceAlt: '#FFE4C7',
  border: 'rgba(122,50,10,0.12)',
  text: '#3A1E0A',
  textMuted: '#A56B3D',
  accent: '#F2762E',
  accentInk: '#FFFFFF',
  good: '#3F9E64',
  danger: '#D8452F',
};

export const midnight: Palette = {
  bg: '#0A0E1F',
  surface: '#141A33',
  surfaceAlt: '#1C2444',
  border: 'rgba(180,190,255,0.14)',
  text: '#EAEDFF',
  textMuted: '#9AA3D6',
  accent: '#6E7CFF',
  accentInk: '#0A0E1F',
  good: '#4ADE9A',
  danger: '#FF6B6B',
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
  gold: '#E8B84B', // the app's one existing "premium/mastery" accent (was inline-only in ui.tsx's gold-frame avatar border)
  line: 'rgba(26,14,20,0.09)',
  // category logo chip colors, exactly as in ORIGINAL.html
  catTobacco: '#F2755B',
  catAlcohol: '#A78BFA',
  catMind: '#FF6FA0',
  catStudy: '#FFB648',
  catScreen: '#4FB6C4',
  // Not in ORIGINAL.html — Vaping is a deliberate addition beyond the
  // original design (tracked as its own screen, not folded into Tobacco).
  // Picked to sit clearly apart from every color above, incl. catScreen's
  // teal.
  catVaping: '#5B8DEF',
};
