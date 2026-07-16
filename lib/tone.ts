// ============================================================================
// lib/tone.ts — applies the user's chosen tone (gentle vs. direct/tough-
// love, lib/trackers.ts's TONE_KEY) to copy that's been given an explicit
// variant. Not every string in the app has one — this is applied at a
// deliberate, representative set of high-visibility spots (challenge
// framing, craving support, coping tools), not rewritten everywhere.
// ============================================================================

import { Tone } from './trackers';

export function toneText(tone: Tone, variants: { gentle: string; direct: string }): string {
  return tone === 'direct' ? variants.direct : variants.gentle;
}
