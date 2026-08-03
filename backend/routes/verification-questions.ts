// ============================================================================
// app/api/verification-questions+api.ts — task-specific verification
// questions for marking a Challenge or Study goal done.
// ----------------------------------------------------------------------------
// POST { taskText: string, subjects?: string[] } -> { questions, source }.
//
// AI-generated (Claude) when a key is configured and the daily rate limit
// (verification_question_generations, migration 0031) has room; falls back
// to the template (backend/lib/verificationTemplates.ts) whenever: no key is
// configured, the rate limit is used up, the API call errors, or the
// response fails strict validation. The fallback is always the same
// function either way — there's no separate "degraded" code path to keep in
// sync, just one template implementation used from three different
// triggers.
// ============================================================================

import { getAuthed, hasAiConsent, json, readJsonWithLimit, withCors, corsPreflight } from '../lib/authed';
import { callAI } from '../lib/ai';
import { templateQuestionsFor, isValidQuestionSet, VerificationQuestion } from '../lib/verificationTemplates';

// Reject absurdly large request bodies before JSON.parse ever runs — a real
// task description is a sentence, not a novel, so a generous cap here is
// only useful for burning CPU/memory on an oversized parse. Enforced against
// the actual bytes received (M7), not the client-supplied Content-Length
// header, which a caller could understate while streaming more anyway.
const MAX_REQUEST_BYTES = 16 * 1024; // 16KB

async function handlePOST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  const bodyRes = await readJsonWithLimit<{ taskText?: string; subjects?: string[] }>(req, MAX_REQUEST_BYTES);
  if (!bodyRes.ok) return json({ error: bodyRes.error }, bodyRes.status);
  const body = bodyRes.data;

  const taskText = body.taskText?.trim().slice(0, 500);
  if (!taskText) return json({ error: 'taskText is required.' }, 400);
  const subjects = Array.isArray(body.subjects)
    ? body.subjects.filter((s) => typeof s === 'string').slice(0, 20)
    : undefined;

  const fallback = () => templateQuestionsFor(taskText, { subjects });

  // 0055: this route previously had no consent check at all — the task text
  // went to Anthropic unconditionally. Same gate as journal-prompt and
  // weekly-reflection now: no consent, straight to the (free, always
  // available) template, same as every other reason this call gets skipped
  // below.
  if (!(await hasAiConsent(authed))) {
    return json({ questions: fallback(), source: 'template' });
  }

  // The rate limit guards the AI call specifically — the template is free to
  // compute, so running out of quota just means every request gets the
  // template instead of an error.
  const { data: remaining } = await authed.db.rpc('verification_question_generations_remaining_today');
  if (!remaining || remaining <= 0) {
    return json({ questions: fallback(), source: 'template' });
  }

  // Logged before the call so a retry (or an error below) still counts
  // against the cap — same discipline as generate_challenges (0016).
  await authed.db.rpc('log_verification_question_generation');

  const ai = await callAI(
    `Task: "${taskText}"${subjects?.length ? `\nThe user's subjects: ${subjects.join(', ')}` : ''}\n\n` +
      'Return ONLY strict JSON matching exactly:\n' +
      '{"questions":[{"question":string,"type":"chips"|"emoji"|"text","options"?:string[]}]}\n\n' +
      'Rules:\n' +
      '- 1 or 2 questions total.\n' +
      '- At most one question may be type "text" (short optional free-text), and only if chips/emoji genuinely don\'t fit — never as the only question.\n' +
      '- At least one question must be "chips" or "emoji" with 2-5 short options (each under 20 characters).\n' +
      '- Prefer "emoji" for a feeling/how-it-went question.\n' +
      '- Questions must be specific to the task text above, not generic ("did you do it?" is never acceptable).\n' +
      '- Never imply the user might be lying. Reflective tone only ("what/how"), never accusatory ("did you really").\n' +
      'Return ONLY the JSON object — no markdown, no commentary.',
    {
      system:
        'You write short, specific verification questions for a teen habit-tracking app. When someone marks a personal task done, you generate quick reflection questions that would be easy to answer honestly if they actually did it, and awkward to fake convincingly — never accusatory, never implying doubt. You return strict JSON only.',
      maxTokens: 300,
      temperature: 0.6,
    },
  );

  if (!ai.ok) {
    return json({ questions: fallback(), source: 'template' });
  }

  let parsed: unknown;
  try {
    // Defensive: strip a stray ```json ... ``` fence if the model adds one
    // despite being told not to.
    const cleaned = ai.text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return json({ questions: fallback(), source: 'template' });
  }

  const questions = (parsed as { questions?: unknown } | null)?.questions;
  if (!isValidQuestionSet(questions)) {
    return json({ questions: fallback(), source: 'template' });
  }

  return json({ questions: questions as VerificationQuestion[], source: 'ai' });
}

// M-03 (security audit): see backend/lib/authed.ts's withCors/corsPreflight.
export const POST = withCors(handlePOST);
export const OPTIONS = corsPreflight;
