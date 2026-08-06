// ============================================================================
// lib/distortionHistory.ts — a "worth revisiting" surface for the Cognitive
// Distortion Catcher, using the exact same Leitner scheduler already proven
// on Study's flashcards (lib/spacedRepetition.ts) instead of a new algorithm.
// ----------------------------------------------------------------------------
// Distortion Catcher itself is stateless/single-shot (see its own header) —
// nothing was ever kept after the result was shown once. This adds the one
// thing worth keeping: which distortion PATTERNS (not individual worries —
// the pattern name, like "Catastrophizing") keep coming up, so the app can
// nudge a re-read of that pattern's reframe later instead of the insight
// evaporating the moment the screen closes.
//
// A pattern that recurs resets to box 1 (due right away) rather than
// advancing — recurring means it's still an active habit of thought, not
// something to space further out. Only "Reviewed" (a deliberate re-read)
// advances the box, mirroring flashcards' "Got it" / "Still learning" split.
// ============================================================================

import { getJSON, setJSON } from './localStore';
import { nextReview, isCardDue, orderBySchedule } from './spacedRepetition';

export interface DistortionRecord {
  name: string;
  reframe: string;
  box?: number;
  dueAt?: number;
  timesSeen: number;
}

export interface DistortionHistoryState { items: DistortionRecord[] }
export const DISTORTION_HISTORY_KEY = 'eq_distortion_history_v1';
export const DEFAULT_DISTORTION_HISTORY: DistortionHistoryState = { items: [] };

export async function recordDistortion(name: string, reframe: string): Promise<void> {
  const state = await getJSON(DISTORTION_HISTORY_KEY, DEFAULT_DISTORTION_HISTORY);
  const now = Date.now();
  const existing = state.items.find((i) => i.name === name);
  const items = existing
    ? state.items.map((i) => i.name === name
        ? { ...i, reframe, timesSeen: i.timesSeen + 1, box: 1, dueAt: now }
        : i)
    : [...state.items, { name, reframe, timesSeen: 1, box: 1, dueAt: now }];
  await setJSON(DISTORTION_HISTORY_KEY, { items });
}

export async function markDistortionReviewed(name: string): Promise<void> {
  const state = await getJSON(DISTORTION_HISTORY_KEY, DEFAULT_DISTORTION_HISTORY);
  const items = state.items.map((i) => i.name === name ? { ...i, ...nextReview(i, true) } : i);
  await setJSON(DISTORTION_HISTORY_KEY, { items });
}

// Only the single soonest-due pattern, and only if genuinely due — this is
// a quiet nudge, not a queue to clear, so it never shows more than one item
// or nags about something not due yet.
export async function mostDueDistortion(): Promise<DistortionRecord | null> {
  const state = await getJSON(DISTORTION_HISTORY_KEY, DEFAULT_DISTORTION_HISTORY);
  if (!state.items.length) return null;
  const [first] = orderBySchedule(state.items);
  return isCardDue(first) ? first : null;
}
