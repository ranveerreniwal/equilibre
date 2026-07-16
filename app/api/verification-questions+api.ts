// ============================================================================
// app/api/verification-questions+api.ts — task-specific verification
// questions for marking a Challenge or Study goal done.
// ----------------------------------------------------------------------------
// POST { taskText: string, subjects?: string[] } -> { questions, source }.
//
// Step 3 of the build: template-only for now (see
// backend/lib/verificationTemplates.ts) — this proves the endpoint and its
// request/response shape end-to-end before the AI layer (and the rate limit
// that specifically guards it) is added on top in a later step. There's
// nothing to rate-limit yet since the template is free to compute.
// ============================================================================

import { getAuthed, json } from '../../backend/lib/authed';
import { templateQuestionsFor } from '../../backend/lib/verificationTemplates';

export async function POST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  let body: { taskText?: string; subjects?: string[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid request body.' }, 400);
  }

  const taskText = body.taskText?.trim();
  if (!taskText) return json({ error: 'taskText is required.' }, 400);
  const subjects = Array.isArray(body.subjects) ? body.subjects.filter((s) => typeof s === 'string') : undefined;

  const questions = templateQuestionsFor(taskText, { subjects });
  return json({ questions, source: 'template' });
}
