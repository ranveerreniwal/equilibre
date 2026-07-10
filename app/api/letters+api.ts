// ============================================================================
// app/api/letters+api.ts — "Letter to future me" with a real server seal.
// ----------------------------------------------------------------------------
// The spec wants letters "completely inaccessible until 30 days have elapsed."
// A client-side lock is theatre — anyone can read local storage. So the seal is
// enforced HERE: on GET we return each letter's metadata always, but the body
// ONLY when now() >= unlock_at. Before then, body is null and the client shows
// a sealed card with a countdown.
//
//   POST { body }        -> seal a new letter for 30 days
//   GET                  -> list letters; locked ones have body: null
// ============================================================================

import { getAuthed, json } from '../../backend/lib/authed';

const SEAL_DAYS = 30;

export async function POST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  let payload: { body?: string };
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body.' }, 400);
  }
  const body = (payload.body ?? '').trim();
  if (!body) return json({ error: 'Letter body is empty.' }, 400);
  if (body.length > 5000) return json({ error: 'Letter is too long (5000 char max).' }, 400);

  const unlockAt = new Date(Date.now() + SEAL_DAYS * 24 * 3600 * 1000).toISOString();

  const { data, error } = await authed.db
    .from('future_letters')
    .insert({ user_id: authed.userId, body, unlock_at: unlockAt })
    .select('id, created_at, unlock_at')
    .single();

  if (error) return json({ error: error.message }, 500);
  return json({ ok: true, letter: data }, 201);
}

export async function GET(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  const { data, error } = await authed.db
    .from('future_letters')
    .select('id, body, created_at, unlock_at')
    .order('created_at', { ascending: false });

  if (error) return json({ error: error.message }, 500);

  const now = Date.now();
  // Mask the body of any letter that hasn't reached its unlock time.
  type LetterRow = { id: string; body: string; created_at: string; unlock_at: string };
  const letters = (data ?? []).map((l: LetterRow) => {
    const unlocked = new Date(l.unlock_at).getTime() <= now;
    return {
      id: l.id,
      created_at: l.created_at,
      unlock_at: l.unlock_at,
      unlocked,
      body: unlocked ? l.body : null,
    };
  });

  return json({ letters });
}
