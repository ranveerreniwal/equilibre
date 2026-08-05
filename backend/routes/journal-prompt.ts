// ============================================================================
// app/api/journal-prompt+api.ts — adaptive daily journal prompt.
// ----------------------------------------------------------------------------
// GET this endpoint to receive today's journaling prompt. If the user wrote
// yesterday, we pass that entry to the AI model (backend/lib/ai.ts, Groq)
// and ask for a warm, specific follow-up question. If not (or if AI isn't
// configured yet), we fall back to a rotating library of gentle prompts so
// the feature always works.
//
// Privacy note: the journal is owner-only at the DB level. This route runs as
// the user (via their token), so it can read their own entry — and no one
// else's. The entry text is sent to the model only to generate the next
// prompt; we do not store anything it returns beyond the prompt string.
// ============================================================================

import { getAuthed, hasAiConsent, json, serverError, withCors, corsPreflight } from '../lib/authed';
import { callAI } from '../lib/ai';

const FALLBACK_PROMPTS = [
  'What is one small thing that went okay today?',
  'What is taking up the most space in your mind right now?',
  'If today had a title, what would it be — and why?',
  'What is something you handled today that you were dreading?',
  'Name one thing you can let go of before tomorrow.',
  'Who or what are you quietly grateful for today?',
  'What did your body need today that you did or didn’t give it?',
];

function fallbackPrompt(): string {
  const i = new Date().getDate() % FALLBACK_PROMPTS.length;
  return FALLBACK_PROMPTS[i];
}

async function handleGET(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  // H1/0055: journal text only ever gets read here — let alone sent to the
  // AI model — once the server's own record shows consent (lib/aiConsent.ts
  // records it via record_ai_consent()). Checked against the DB, not a
  // client-supplied query param, which used to be trusted verbatim. Without
  // it, skip straight to the library fallback; the entry is never even
  // fetched.
  if (!(await hasAiConsent(authed))) {
    return json({ prompt: fallbackPrompt(), source: 'library' });
  }

  // Fetch the most recent journal entry from the last ~36h (RLS: owner-only).
  const since = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
  const { data: entries, error } = await authed.db
    .from('journal_entries')
    .select('body, created_at')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1);

  // M-01 (security audit): don't leak raw Postgres error detail to clients.
  if (error) {
    return serverError('journal-prompt', error, 'Could not load your journal prompt right now.');
  }

  const last = entries?.[0]?.body?.trim();
  if (!last) {
    return json({ prompt: fallbackPrompt(), source: 'library' });
  }

  // Daily cap on the AI call itself (migration 0036) — same pattern as
  // verification-questions (0031). The library fallback below is free to
  // compute, so running out of quota just means a rotating prompt instead
  // of an AI-generated one, not an error.
  const { data: remaining } = await authed.db.rpc('journal_prompt_generations_remaining_today');
  if (!remaining || remaining <= 0) {
    return json({ prompt: fallbackPrompt(), source: 'library' });
  }
  await authed.db.rpc('log_journal_prompt_generation');

  const ai = await callAI(
    `Yesterday a teenager wrote this private journal entry:\n\n"""${last}"""\n\n` +
      `Write ONE short, warm, non-judgmental follow-up question (max 20 words) ` +
      `that gently invites them to reflect further today. Return only the question.`,
    {
      system:
        'You are a caring, trauma-informed journaling companion for teenagers. ' +
        'You never diagnose, never moralize, and keep a calm, encouraging tone.',
      maxTokens: 60,
      temperature: 0.8,
    },
  );

  if (!ai.ok) {
    // AI not configured or errored — quietly use the library.
    return json({ prompt: fallbackPrompt(), source: 'library' });
  }
  return json({ prompt: ai.text, source: 'ai' });
}

// M-03 (security audit): see backend/lib/authed.ts's withCors/corsPreflight.
export const GET = withCors(handleGET);
export const OPTIONS = corsPreflight;
