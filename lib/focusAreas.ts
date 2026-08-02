// ============================================================================
// lib/focusAreas.ts — the selectable focus-area list, shared between
// app/onboarding.tsx (first selection) and app/settings.tsx (editing it
// later). Previously defined only inside onboarding.tsx, with no way to
// ever change it again afterward despite onboarding's own copy promising
// "you can change this later" — moved here so both places read the exact
// same list instead of onboarding having one nobody else can reach.
// ============================================================================

import { colors } from './theme';
import { IconName } from './icons';

export interface AreaOption { key: string; label: string; icon: IconName; color: string }

export const AREAS: AreaOption[] = [
  { key: 'tobacco', label: 'Tobacco', icon: 'tobacco', color: colors.catTobacco },
  { key: 'alcohol', label: 'Alcohol', icon: 'alcohol', color: colors.catAlcohol },
  // Not in ORIGINAL.html — same opt-in treatment as Alcohol above (not in
  // DEFAULT_SELECTED below, which otherwise matches the original exactly).
  { key: 'vaping', label: 'Vaping', icon: 'vape', color: colors.catVaping },
  { key: 'mind', label: 'Emotional wellbeing', icon: 'mind', color: colors.catMind },
  { key: 'study', label: 'Academics', icon: 'academics', color: colors.catStudy },
  { key: 'screen', label: 'Technology', icon: 'screen', color: colors.catScreen },
];
// Matches ORIGINAL.html's default-selected onboarding options exactly.
export const DEFAULT_SELECTED = ['tobacco', 'mind', 'study', 'screen'];
