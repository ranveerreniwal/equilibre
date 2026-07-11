// ============================================================================
// app/api/letters+api.ts — "Letter to future me" with a real server seal.
// ----------------------------------------------------------------------------
// The spec wants letters "completely inaccessible until 30 days have elapsed."
// A client-side lock is theatre — anyone can read local storage. The seal is
// enforced in the DATABASE, not here: future_letters has no SELECT policy at
// all (migration 0012), so the only way to read a letter — from this route or
// any other client holding the user's own session — is the my_letters() RPC,
// which masks body to null in SQL until unlock_at. This route just forwards
// that result; it isn't what makes the seal real.
//
//   POST { body, id?, photoPaths? }  -> seal a new letter for 30 days
//   GET                              -> list letters; locked ones have body: null
//
// Photos are uploaded straight to the private letter-photos bucket by the
// client BEFORE calling POST (see app/tabs/letter.tsx), at
// {user_id}/{id}/... — id is client-generated so that path can exist before
// this row does. This route just records which paths belong to the letter;
// storage RLS (migration 0013) is what actually keeps them unreadable before
// unlock_at, same division of labor as body/my_letters(). Trusting whatever
// path strings the client sends is safe: the storage SELECT policy re-checks
// ownership + unlock_at against future_letters at read time regardless of
// what's stored here, so a forged path just resolves to nothing.
// ============================================================================

import { getAuthed, json } from '../../backend/lib/authed';

const SEAL_DAYS = 30;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  let payload: { body?: string; id?: string; photoPaths?: string[] };
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body.' }, 400);
  }
  const body = (payload.body ?? '').trim();
  if (!body) return json({ error: 'Letter body is empty.' }, 400);
  if (body.length > 5000) return json({ error: 'Letter is too long (5000 char max).' }, 400);
  if (payload.id && !UUID_RE.test(payload.id)) return json({ error: 'Invalid letter id.' }, 400);
  const photoPaths = Array.isArray(payload.photoPaths)
    ? payload.photoPaths.filter((p) => typeof p === 'string').slice(0, 5)
    : [];

  const unlockAt = new Date(Date.now() + SEAL_DAYS * 24 * 3600 * 1000).toISOString();

  const row: Record<string, unknown> = { user_id: authed.userId, body, unlock_at: unlockAt, photo_paths: photoPaths };
  if (payload.id) row.id = payload.id;

  // No .select() here: future_letters has no SELECT policy (migration 0012),
  // and under RLS, INSERT ... RETURNING needs one to return anything — asking
  // for it back would make a successful insert look like a failure (0 rows
  // returned -> .single() errors). The client doesn't need the row back.
  const { error } = await authed.db.from('future_letters').insert(row);

  if (error) return json({ error: error.message }, 500);
  return json({ ok: true, unlock_at: unlockAt }, 201);
}

export async function GET(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  // my_letters() (migration 0012) does the unlock masking in SQL, as a
  // SECURITY DEFINER function — future_letters itself has no SELECT policy
  // anymore, so this RPC is the only way to read a letter, from this route
  // or anywhere else. body comes back already null for anything still sealed.
  const { data, error } = await authed.db.rpc('my_letters');

  if (error) return json({ error: error.message }, 500);
  return json({ letters: data ?? [] });
}
