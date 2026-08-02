// ============================================================================
// lib/haptics.ts — thin wrapper around expo-haptics.
// ----------------------------------------------------------------------------
// Every call is best-effort (haptics are unavailable on web and on some
// Android devices; expo-haptics itself throws in those cases) — never worth
// interrupting a real action over a missing buzz. Wired in at a small number
// of choke points rather than every call site individually: lib/ui.tsx's
// Button (a light tap on every press) and lib/useFeedback.tsx's show() (a
// success/error buzz on every toast — which already covers virtually every
// XP award, save, and error across the app for free, the same "one shared
// path" reasoning as lib/actions.ts's awardXp).
// ============================================================================

import * as Haptics from 'expo-haptics';

export const haptics = {
  tap: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  selection: () => Haptics.selectionAsync().catch(() => {}),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  warning: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
};
