// ============================================================================
// lib/personalMilestones.ts — celebrate the user's own real milestones
// (first clean week, a new longest-ever streak) instead of only generic
// round-number milestones (1/7/30/90/180/365 days). Pure arithmetic on
// already-tracked data — bestStreakDays (lib/trackers.ts's TobaccoState),
// no new data collection.
// ============================================================================

// Returns a message only while the CURRENT streak is genuinely beyond the
// user's own previous best — not a one-time toast easily missed, an
// ongoing state that naturally ends the moment they relapse (bestStreakDays
// updates then, days resets to 0, and this stops returning anything).
export function tobaccoPersonalBestMessage(days: number, bestStreakDays: number): string | null {
  if (days <= 0 || days <= bestStreakDays) return null;
  // Exactly day 7 beyond a best that was under a week means this is their
  // first time ever reaching one — a specific, real "first," not a guess.
  if (days === 7) return "Your first clean week — that's a real milestone.";
  // "Longest streak yet" only means something once there's a real past
  // attempt to have beaten — a total first-timer (bestStreakDays still at
  // its default 0) trivially clears this on day 1, which isn't a genuine
  // comparison, just an empty one.
  if (bestStreakDays > 0) return 'This is your longest streak yet.';
  return null;
}
