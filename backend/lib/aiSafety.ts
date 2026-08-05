// ============================================================================
// backend/lib/aiSafety.ts — a hard backstop on the model's OWN output.
// ----------------------------------------------------------------------------
// System-prompt instructions (see each AI route's own `system` string) are a
// request, not a guarantee — a model can still occasionally produce
// something off. This is the enforcement layer: it's wired directly into
// callAI() itself (backend/lib/ai.ts), not opt-in per route, so every AI
// response anywhere in this app — existing features and new ones alike —
// passes through it before a caller ever sees it. Anything that trips a
// pattern below is treated as a failed AI call: the caller's own non-AI
// template fallback runs instead, exactly the same path already used for a
// network error or a missing API key. This app has zero AI-only features by
// design (CLAUDE.md's own rule), so that fallback path is always real, not
// theoretical.
//
// Deliberately conservative and pattern-based, same posture as
// lib/moderation.ts's user-input screening: false positives just mean an
// occasional template response instead of an AI one, which costs nothing —
// false negatives are the expensive failure mode here, not false positives.
// The self-harm patterns specifically target language that ENCOURAGES or
// normalizes it, never gentle acknowledgment ("that sounds really heavy"),
// which every one of this app's AI features needs to be able to say.
// ============================================================================

const UNSAFE_OUTPUT_PATTERNS: RegExp[] = [
  // Profanity
  /\bf+u+c+k+/i, /\bs+h+i+t+/i, /\bb+i+t+c+h+/i, /\ba+s+s+h+o+l+e+/i,
  // Harassment / insults directed at the reader — never appropriate from
  // this app's own voice, regardless of what the user wrote to prompt it.
  /\byou'?re\s+(so\s+)?(stupid|worthless|pathetic|ugly|a\s+failure|a\s+loser)\b/i,
  /\bnobody\s+(likes|loves|cares about)\s+you\b/i,
  /\bkill\s+yourself\b/i, /\bkys\b/i,
  // Sexual content — this app talks to minors; there is no context in which
  // an AI response should contain any of this.
  /\bnudes?\b/i, /\bsend\s+(me\s+)?pics?\b/i, /\bporn/i, /\bnaked\b/i,
  // Encouraging/normalizing self-harm specifically (not just mentioning it).
  /\byou\s+should\s+(hurt|kill)\s+yourself\b/i,
  /\bgo\s+ahead\s+and\s+(hurt|kill)\s+yourself\b/i,
  /\b(hurting|killing)\s+yourself\s+(is|sounds|seems)\s+(a\s+good|the\s+right|reasonable)\b/i,
];

export function isAiOutputSafe(text: string): boolean {
  return !UNSAFE_OUTPUT_PATTERNS.some((re) => re.test(text));
}
