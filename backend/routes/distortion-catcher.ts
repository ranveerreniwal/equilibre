// ============================================================================
// app/api/distortion-catcher+api.ts — Cognitive Distortion Catcher.
// ----------------------------------------------------------------------------
// POST { text: string, tone? } -> { distortion, distortionName, reframe,
// source }. AI-generated (Groq) when a key is configured, consent is given,
// and the daily cap has room; falls back to backend/lib/distortionTemplates.ts's
// keyword heuristic otherwise — same "always a real result, never AI-only"
// posture as verification-questions+api.ts.
// ============================================================================

import { getAuthed, hasAiConsent, json, readJsonWithLimit, withCors, corsPreflight } from '../lib/authed';
import { callAI } from '../lib/ai';
import { buildSystemPrompt, parseAiTone } from '../lib/aiVoice';
import { catchDistortion, isValidDistortionResult, DistortionResult } from '../lib/distortionTemplates';

const MAX_REQUEST_BYTES = 8 * 1024;
const MAX_TEXT_CHARS = 2000;

const PERSONA = `You help a teenager notice ONE cognitive distortion (unhelpful thinking pattern) in something they wrote, the way a good CBT worksheet would — never a diagnosis, never clinical labeling of the person themselves, only the thought pattern. Standard categories: catastrophizing, overgeneralization, should statements, mind reading, labeling, black-and-white thinking, personalization, emotional reasoning.

Return ONLY strict JSON matching exactly:
{"distortion": string|null, "distortionName": string|null, "reframe": string|null}

Rules:
- If nothing clearly fits one of these patterns, return all three fields as null — do not force a match onto ordinary text.
- "distortion" is a short machine key (e.g. "catastrophizing"); "distortionName" is the human-readable name (e.g. "Catastrophizing").
- "reframe" is ONE short, gentle question or reframe (max 30 words) that invites them to look at the thought differently — never tells them they're wrong to feel what they feel.
- Return ONLY the JSON object — no markdown, no commentary.`;

async function handlePOST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  const bodyRes = await readJsonWithLimit<{ text?: string; tone?: string }>(req, MAX_REQUEST_BYTES);
  if (!bodyRes.ok) return json({ error: bodyRes.error }, bodyRes.status);
  const body = bodyRes.data;

  const text = body.text?.trim().slice(0, MAX_TEXT_CHARS);
  if (!text) return json({ error: 'text is required.' }, 400);
  const tone = parseAiTone(body.tone);

  const fallback = (): DistortionResult => catchDistortion(text);

  if (!(await hasAiConsent(authed))) {
    return json({ ...fallback(), source: 'template' });
  }

  const { data: remaining } = await authed.db.rpc('distortion_catcher_generations_remaining_today');
  if (!remaining || remaining <= 0) {
    return json({ ...fallback(), source: 'template' });
  }
  await authed.db.rpc('log_distortion_catcher_generation');

  const ai = await callAI(`Here is what the teenager wrote:\n\n"""${text}"""`, {
    system: buildSystemPrompt(PERSONA, tone),
    maxTokens: 200,
    temperature: 0.5,
  });

  if (!ai.ok) {
    return json({ ...fallback(), source: 'template' });
  }

  let parsed: unknown;
  try {
    const cleaned = ai.text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return json({ ...fallback(), source: 'template' });
  }

  if (!isValidDistortionResult(parsed)) {
    return json({ ...fallback(), source: 'template' });
  }
  return json({ ...parsed, source: 'ai' });
}

export const POST = withCors(handlePOST);
export const OPTIONS = corsPreflight;
