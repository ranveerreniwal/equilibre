// ============================================================================
// lib/spacedRepetition.ts — Leitner-box scheduling for Study's flashcards.
// ----------------------------------------------------------------------------
// Research review (Équilibre — What Actually Helps, Aug 2026): spaced
// repetition — resurfacing a card at increasing intervals as it's answered
// correctly, sooner if missed — is one of the most consistently well-
// supported study techniques in the literature, and Study's flashcards
// previously had none: a flat array cycled in order, with only a lifetime
// "Got it" tally. A 5-box Leitner schedule is enough here — no ML/algorithm
// needed, same "simple and honest" posture as everything else in this app's
// local trackers.
// ============================================================================

export const LEITNER_MAX_BOX = 5;
// Index = box - 1. Box 1 (just missed, or brand new) is due immediately —
// there's no benefit to delaying a card the learner just got wrong.
const BOX_INTERVAL_DAYS = [0, 1, 3, 7, 14];

export function isCardDue(card: { box?: number; dueAt?: number }, now: number = Date.now()): boolean {
  return (card.dueAt ?? 0) <= now;
}

// Called after "Got it" / "Still learning" — advances a card to its next
// box (capped at LEITNER_MAX_BOX) on success, or drops it back to box 1
// (due again right away) on a miss.
export function nextReview(card: { box?: number }, known: boolean, now: number = Date.now()): { box: number; dueAt: number } {
  const box = known ? Math.min((card.box ?? 1) + 1, LEITNER_MAX_BOX) : 1;
  const dueAt = now + BOX_INTERVAL_DAYS[box - 1] * 24 * 3600 * 1000;
  return { box, dueAt };
}

// Due cards first (soonest-due first), then not-yet-due cards in their
// original order — review always has something to do even if nothing is
// strictly due yet, but due cards are never buried behind fresh ones.
export function orderBySchedule<T extends { box?: number; dueAt?: number }>(cards: T[], now: number = Date.now()): T[] {
  return [...cards].sort((a, b) => {
    const aDue = isCardDue(a, now) ? 0 : 1;
    const bDue = isCardDue(b, now) ? 0 : 1;
    if (aDue !== bDue) return aDue - bDue;
    return (a.dueAt ?? 0) - (b.dueAt ?? 0);
  });
}
