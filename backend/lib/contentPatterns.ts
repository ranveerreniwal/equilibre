// ============================================================================
// backend/lib/contentPatterns.ts — shared regex patterns for content
// screening, used by BOTH lib/moderation.ts (user input, client-side) and
// backend/lib/aiSafety.ts (AI output, server-side).
// ----------------------------------------------------------------------------
// Only the categories that genuinely mean the same thing on both surfaces
// live here: profanity, harassment insults, and sexual content — a match is
// a match regardless of whether a human typed it or a model generated it.
//
// Self-harm patterns are deliberately NOT here and never should be — the two
// surfaces need different sensitivity for that category specifically.
// lib/moderation.ts's self-harm check exists to catch a USER expressing
// self-harm ideation, however gently, so it can redirect them to Support;
// aiSafety.ts's self-harm check exists to catch the AI ENCOURAGING or
// normalizing self-harm, and must NOT trip on the AI gently acknowledging
// distress ("that sounds really heavy") — every AI feature in this app needs
// to be able to say things like that. Merging these would either make the
// AI screen block supportive language (too broad) or make user-input
// screening miss ideation that isn't phrased as encouragement (too narrow).
// Keep them separate, in their own files, with this comment as the pointer.
// ============================================================================

export const PROFANITY_PATTERNS: RegExp[] = [
  /\bf+u+c+k+/i, /\bs+h+i+t+/i, /\bb+i+t+c+h+/i, /\ba+s+s+h+o+l+e+/i,
];

export const HARASSMENT_PATTERNS: RegExp[] = [
  /\bkill\s+yourself\b/i, /\bkys\b/i,
  /\byou'?re\s+(so\s+)?(stupid|worthless|pathetic|ugly)\b/i,
];

export const SEXUAL_PATTERNS: RegExp[] = [
  /\bnudes?\b/i, /\bsend\s+(me\s+)?pics?\b/i, /\bnaked\b/i, /\bporn/i,
];
