// ============================================================================
// backend/lib/aiVoice.ts — the shared voice every AI feature in this app
// writes in, so a Groq-generated response reads like it came from the same
// app as the hand-written copy next to it, not a generic chatbot bolted on.
// ----------------------------------------------------------------------------
// Two layers, always both applied:
// 1. A house-voice + safety preamble, non-negotiable, prepended to every
//    system prompt regardless of feature — caring, teen-appropriate, never
//    diagnoses, never moralizes or judges, never hurtful. This is a request
//    of the model (a system prompt is never a hard guarantee on its own);
//    backend/lib/aiSafety.ts is the actual enforcement layer that backs it
//    up on every single response, not just this one.
// 2. The user's own gentle/direct tone choice (lib/tone.ts, TONE_KEY) — the
//    exact same two registers the app's hand-written copy already switches
//    between elsewhere (challenge framing, craving support), so AI-
//    generated text reads as the same voice as everything around it, not a
//    separate persona. TONE_KEY is local-only on the client, so routes
//    receive it as an explicit request param (same pattern weekly-
//    reflection.ts already uses for tzOffsetMin) rather than trying to read
//    local storage from the server.
// ============================================================================

export type AiTone = 'gentle' | 'direct';

const HOUSE_VOICE = `You are part of Équilibre, a private wellness companion app for teenagers covering tobacco, alcohol, vaping, emotional wellbeing, academics, and screen time. Follow these rules without exception, no matter what the user writes:
- Be genuinely empathetic and warm. Never be dismissive, sarcastic, cold, or robotic.
- Never insult, judge, shame, or moralize at the person you're talking to.
- Never diagnose a mental health condition or claim clinical authority — you are a companion, not a clinician.
- Never encourage or normalize self-harm, substance use, or any harmful behavior. If someone's words suggest they may be in real danger, gently point toward real support (a trusted person, a crisis line) rather than trying to handle it yourself.
- Never use profanity, sexual content, or anything inappropriate for a teenager.
- Be specific and genuine, not generic or hype-y — no exclamation-point enthusiasm, no empty affirmations, no clinical jargon.`;

const TONE_VOICE: Record<AiTone, string> = {
  gentle: 'Write in a soft, reassuring, patient register — this person responds best to warmth and gentle encouragement, with no pressure.',
  direct: 'Write in a matter-of-fact, straightforward register — this person responds best to direct, honest language, not softened platitudes, while still being kind, never harsh.',
};

// featurePersona is the specific task/character for one route (e.g. "You
// help teens practice a hard conversation before having it for real...") —
// composed on top of the two layers above, never replacing them.
export function buildSystemPrompt(featurePersona: string, tone: AiTone = 'gentle'): string {
  return `${HOUSE_VOICE}\n\n${TONE_VOICE[tone]}\n\n${featurePersona}`;
}

// Client sends whatever's in lib/trackers.ts's TONE_KEY; anything else
// (missing, malformed) defaults to 'gentle' — the app's own baseline
// default for everyone who hasn't explicitly chosen 'direct'.
export function parseAiTone(value: unknown): AiTone {
  return value === 'direct' ? 'direct' : 'gentle';
}
