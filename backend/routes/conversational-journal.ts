// ============================================================================
// app/api/conversational-journal+api.ts — a real back-and-forth journaling
// conversation, distinct from journal-prompt+api.ts's single daily prompt.
// ----------------------------------------------------------------------------
// POST { messages: {role:'user'|'assistant', content}[], tone? } -> one AI
// reply continuing the conversation. The client owns the conversation state
// (this route is stateless per-call, same as every other AI route in this
// schema) — nothing is persisted here. When the user is done, the client
// compresses the transcript into a single lib/actions.ts saveJournal() call,
// so a conversation becomes a completely normal journal entry: same crisis-
// keyword scan, same Data Auto-Burn option, same everything.
//
// AI consent (hasAiConsent) gates whether any message text is ever sent to
// Groq — same pattern as every other consent-gated AI route. Declining, or
// hitting the daily cap, or an AI failure (including a safety-check trip in
// backend/lib/aiSafety.ts) all fall through to the same warm, rotating
// template reply, so the feature never just breaks.
// ============================================================================

import { getAuthed, hasAiConsent, json, readJsonWithLimit, withCors, corsPreflight } from '../lib/authed';
import { callAI, ChatMessage } from '../lib/ai';
import { buildSystemPrompt, parseAiTone } from '../lib/aiVoice';

const MAX_REQUEST_BYTES = 16 * 1024; // a whole conversation so far, still small
const MAX_MESSAGES = 20; // one sitting's worth of back-and-forth, not unbounded
const MAX_MESSAGE_CHARS = 4000;

const FALLBACK_REPLIES = [
  "Thank you for sharing that. What's one small part of this that feels most present right now?",
  "That sounds like a lot to carry. What would help even a little bit today?",
  "I hear you. Is there anything underneath this you haven't said yet?",
  "That's real. What do you think you need most right now — to be heard, or to figure something out?",
  "Thanks for writing that down. What would you tell a friend going through this?",
];

function fallbackReply(): string {
  return FALLBACK_REPLIES[Math.floor(Math.random() * FALLBACK_REPLIES.length)];
}

const PERSONA = `You are having a real, warm, back-and-forth journaling conversation with a teenager — not writing an essay, not a therapist running a session. Rules for this feature specifically:
- Respond in 2-4 short sentences, never a long paragraph.
- Ask exactly ONE thoughtful, specific follow-up question based on what they actually just wrote — never a generic "how did that make you feel?"
- Reflect back something specific they said before asking anything, so it's clear you actually read it.
- Never rush them toward a resolution or silver lining they haven't reached themselves.`;

async function handlePOST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  const bodyRes = await readJsonWithLimit<{ messages?: ChatMessage[]; tone?: string }>(req, MAX_REQUEST_BYTES);
  if (!bodyRes.ok) return json({ error: bodyRes.error }, bodyRes.status);
  const body = bodyRes.data;

  const messages = Array.isArray(body.messages) ? body.messages.slice(-MAX_MESSAGES) : [];
  const cleaned: ChatMessage[] = messages
    .filter((m): m is ChatMessage => !!m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }));

  const last = cleaned[cleaned.length - 1];
  if (!last || last.role !== 'user' || !last.content.trim()) {
    return json({ error: 'messages must end with a non-empty user message.' }, 400);
  }
  const history = cleaned.slice(0, -1);
  const tone = parseAiTone(body.tone);

  if (!(await hasAiConsent(authed))) {
    return json({ reply: fallbackReply(), source: 'template' });
  }

  const { data: remaining } = await authed.db.rpc('conversational_journal_generations_remaining_today');
  if (!remaining || remaining <= 0) {
    return json({ reply: fallbackReply(), source: 'template' });
  }
  await authed.db.rpc('log_conversational_journal_generation');

  const ai = await callAI(last.content, {
    system: buildSystemPrompt(PERSONA, tone),
    history,
    maxTokens: 200,
    temperature: 0.85,
  });

  if (!ai.ok) {
    return json({ reply: fallbackReply(), source: 'template' });
  }
  return json({ reply: ai.text, source: 'ai' });
}

// M-03 (security audit convention): see backend/lib/authed.ts's withCors/corsPreflight.
export const POST = withCors(handlePOST);
export const OPTIONS = corsPreflight;
