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
// shows them as options, never as a wall.
export interface Helpline { name: string; contact: string; note: string; }

export const HELPLINES: Helpline[] = [
  { name: '988 Suicide & Crisis Lifeline (US)', contact: 'Call or text 988', note: '24/7, free, confidential' },
  { name: 'Crisis Text Line', contact: 'Text HOME to 741741', note: 'US/CA · text-based support' },
  { name: 'Samaritans (UK & ROI)', contact: 'Call 116 123', note: '24/7, free to call' },
  { name: 'Find A Helpline (global)', contact: 'findahelpline.com', note: 'Search your country' },
];
