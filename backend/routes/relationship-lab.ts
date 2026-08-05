// ============================================================================
// app/api/relationship-lab+api.ts — practice a hard conversation before
// having it for real, by roleplaying against an AI playing "the other
// person" in a scenario the user describes.
// ----------------------------------------------------------------------------
// POST { scenario: string, messages: ChatMessage[], mode?: 'roleplay'|
// 'feedback', tone? } -> { reply: string, source: 'ai'|'template' }.
//
// 'roleplay' mode (default): the AI stays in character as the other person.
// 'feedback' mode: the AI steps out of character and gives brief, kind
// feedback on the practiced conversation so far — a deliberately separate
// mode rather than letting the roleplay drift into advice mid-scene.
//
// Same consent/rate-limit/fallback posture as every other AI route here.
// Extra safety note in the persona itself (backend/lib/aiVoice.ts's house
// voice + backend/lib/aiSafety.ts's output check both still apply on top):
// roleplay features are the ones most likely to get steered somewhere
// inappropriate, so this explicitly declines to play along with anything
// that isn't a real conversation-practice request.
// ============================================================================

import { getAuthed, hasAiConsent, json, readJsonWithLimit, withCors, corsPreflight } from '../lib/authed';
import { callAI, ChatMessage } from '../lib/ai';
import { buildSystemPrompt, parseAiTone } from '../lib/aiVoice';

const MAX_REQUEST_BYTES = 16 * 1024;
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 2000;
const MAX_SCENARIO_CHARS = 1000;

const FALLBACK_ROLEPLAY = [
  "I'm listening. Go ahead and say what you were planning to say.",
  "Okay — I hear you. What made you want to bring this up?",
  "I'm not sure I follow. Can you say more about what you mean?",
];
const FALLBACK_FEEDBACK =
  "You said what you meant clearly, which is the hardest part. One thing to try next time: pause after the other person responds instead of rushing to your next point — it gives the real conversation room to actually go somewhere.";

function fallbackReply(mode: string): string {
  if (mode === 'feedback') return FALLBACK_FEEDBACK;
  return FALLBACK_ROLEPLAY[Math.floor(Math.random() * FALLBACK_ROLEPLAY.length)];
}

const ROLEPLAY_PERSONA = (scenario: string) => `You help a teenager practice a real, difficult conversation before having it for real, by roleplaying AS THE OTHER PERSON in a scenario they describe.

The scenario they want to practice: """${scenario}"""

Rules:
- Stay in character as the other person in that scenario. Respond the way a realistic, three-dimensional person might — not a pushover who instantly agrees with everything, not a cartoon villain who's needlessly cruel — so the practice is actually useful for a real conversation.
- Keep every reply SHORT — 1-3 sentences, like real spoken dialogue, never a monologue.
- If the scenario isn't actually a practice-worthy conversation (romantic/sexual roleplay, anything about manipulating or harming someone, or anything that isn't really a conversation-practice request), don't play along — gently explain this tool is for practicing real conversations and ask them to describe an actual situation instead.
- Never break character to give advice inside the roleplay itself — feedback happens separately, only when asked for outside the scene.`;

const FEEDBACK_PERSONA = (scenario: string) => `You just finished roleplaying as "the other person" in a conversation a teenager was practicing for real life. The scenario was: """${scenario}"""

Now step OUT of character entirely. Give brief, kind, specific feedback on how they handled the practice conversation — 3-4 sentences total: one genuine thing they did well, and one specific thing they could try differently next time. Never harsh, never generic ("good job!"), always specific to what they actually said.`;

async function handlePOST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  const bodyRes = await readJsonWithLimit<{
    scenario?: string; messages?: ChatMessage[]; mode?: string; tone?: string;
  }>(req, MAX_REQUEST_BYTES);
  if (!bodyRes.ok) return json({ error: bodyRes.error }, bodyRes.status);
  const body = bodyRes.data;

  const scenario = body.scenario?.trim().slice(0, MAX_SCENARIO_CHARS);
  if (!scenario) return json({ error: 'scenario is required.' }, 400);
  const mode = body.mode === 'feedback' ? 'feedback' : 'roleplay';
  const tone = parseAiTone(body.tone);

  const messages = Array.isArray(body.messages) ? body.messages.slice(-MAX_MESSAGES) : [];
  const cleaned: ChatMessage[] = messages
    .filter((m): m is ChatMessage => !!m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }));

  if (!(await hasAiConsent(authed))) {
    return json({ reply: fallbackReply(mode), source: 'template' });
  }

  const { data: remaining } = await authed.db.rpc('relationship_lab_generations_remaining_today');
  if (!remaining || remaining <= 0) {
    return json({ reply: fallbackReply(mode), source: 'template' });
  }
  await authed.db.rpc('log_relationship_lab_generation');

  const persona = mode === 'feedback' ? FEEDBACK_PERSONA(scenario) : ROLEPLAY_PERSONA(scenario);
  const promptContent =
    mode === 'feedback'
      ? 'Give your feedback now, based on the conversation above.'
      : cleaned[cleaned.length - 1]?.content ?? 'Start the scene in character, briefly.';
  const history = mode === 'feedback' ? cleaned : cleaned.slice(0, -1);

  const ai = await callAI(promptContent, {
    system: buildSystemPrompt(persona, tone),
    history,
    maxTokens: 200,
    temperature: 0.85,
  });

  if (!ai.ok) {
    return json({ reply: fallbackReply(mode), source: 'template' });
  }
  return json({ reply: ai.text, source: 'ai' });
}

export const POST = withCors(handlePOST);
export const OPTIONS = corsPreflight;
