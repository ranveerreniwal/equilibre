// ============================================================================
// lib/crisis.ts — local, un-logged crisis keyword detection.
// ----------------------------------------------------------------------------
// Scans journal text ON DEVICE for phrases suggesting acute distress. This runs
// locally and is never sent anywhere; its only effect is to gently surface
// support resources. It is deliberately conservative and NOT a diagnosis — it
// errs toward showing kindness and options, not toward blocking or alarming.
// ============================================================================

const PATTERNS: RegExp[] = [
  /\bkill(ing)?\s+myself\b/i,
  /\bend(ing)?\s+(it|my life)\b/i,
  /\bsuicid/i,
  /\bwant\s+to\s+die\b/i,
  /\bself[-\s]?harm/i,
  /\bhurt(ing)?\s+myself\b/i,
  /\bno\s+reason\s+to\s+(live|go on)\b/i,
  /\bcan'?t\s+go\s+on\b/i,
];

export function detectCrisis(text: string): boolean {
  return PATTERNS.some((re) => re.test(text));
}

// A short, warm set of resources. These are widely-published lines; the app
// shows them as options, never as a wall. Matches ORIGINAL.html's Support
// screen exactly (India-focused, same numbers) so the app doesn't show two
// different, unreconciled helpline lists depending which screen you're on.
export interface Helpline { name: string; contact: string; note: string; }

export const HELPLINES: Helpline[] = [
  { name: 'iCall', contact: 'Call 9152987821', note: 'Free, confidential' },
  { name: 'Vandrevala Foundation', contact: 'Call 1860 2662 345', note: '24/7' },
  { name: 'AASRA', contact: 'Call 9820466726', note: '24/7' },
];

// International fallback for anyone outside India — findahelpline.com is
// ThroughLine's verified directory of real crisis lines in 175+ countries
// (verified accurate as of this writing, not a guessed URL).
export const GLOBAL_HELPLINE_DIRECTORY = {
  label: 'Outside India? Find local help',
  url: 'https://findahelpline.com',
};
