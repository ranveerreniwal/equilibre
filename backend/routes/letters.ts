// ============================================================================
// app/api/letters+api.ts — "Letter to future me" with a real server seal.
// ----------------------------------------------------------------------------
// The spec wants letters "completely inaccessible until 30 days have elapsed."
// A client-side lock is theatre — anyone can read local storage. The seal is
// enforced in the DATABASE, not here, on both ends: future_letters has no
// SELECT policy at all (migration 0012) — reads only happen through
// my_letters(), which masks body to null in SQL until unlock_at — and no
// INSERT policy either (migration 0037) — writes only happen through
// seal_letter(), which computes unlock_at and validates body length itself,
// in SQL. This route just forwards those RPC results; it isn't what makes
// the seal real, and a client bypassing this route entirely (calling
// Supabase directly with its own session token, same as any other client)
// gets the exact same enforcement either way.
//
//   POST { body, id?, photoPaths? }  -> seal a new letter for 30 days
//   GET                              -> list letters; locked ones have body: null
//
// Photos are uploaded straight to the private letter-photos bucket by the
// client BEFORE calling POST (see app/letter.tsx), at
// {user_id}/{id}/... — id is client-generated so that path can exist before
// this row does. seal_letter() only persists paths that actually live under
// the caller's own uid folder; storage RLS (migration 0013) independently
// re-checks ownership + unlock_at against future_letters at read time
// regardless, so a forged path just resolves to nothing either way.
// ============================================================================

import { getAuthed, json, readJsonWithLimit, badRequest, serverError, withCors, corsPreflight } from '../lib/authed';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Reject absurdly large request bodies before JSON.parse ever runs — a
// legitimate letter is capped at 5000 chars server-side (seal_letter), so
// anything past a generous multiple of that is only useful for burning CPU/
// memory on an unauthenticated-cost parse. Enforced against the actual bytes
// received (M7), not the client-supplied Content-Length header.
const MAX_REQUEST_BYTES = 64 * 1024; // 64KB — room for 5000 chars + 5 photo paths + JSON overhead

async function handlePOST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  const bodyRes = await readJsonWithLimit<{ body?: string; id?: string; photoPaths?: string[] }>(req, MAX_REQUEST_BYTES);
  if (!bodyRes.ok) return json({ error: bodyRes.error }, bodyRes.status);
  const payload = bodyRes.data;
  if (payload.id && !UUID_RE.test(payload.id)) return json({ error: 'Invalid letter id.' }, 400);
  const photoPaths = Array.isArray(payload.photoPaths)
    ? payload.photoPaths.filter((p) => typeof p === 'string').slice(0, 5)
    : [];

  const { data, error } = await authed.db
    .rpc('seal_letter', { p_body: payload.body ?? '', p_photo_paths: photoPaths, p_id: payload.id ?? null })
    .single<{ id: string; unlock_at: string }>();

  if (error) return badRequest(error);
  return json({ ok: true, unlock_at: data!.unlock_at }, 201);
}

async function handleGET(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  // my_letters() (migration 0012) does the unlock masking in SQL, as a
  // SECURITY DEFINER function — future_letters itself has no SELECT policy
  // anymore, so this RPC is the only way to read a letter, from this route
  // or anywhere else. body comes back already null for anything still sealed.
  const { data, error } = await authed.db.rpc('my_letters');

  // M-01 (security audit): raw Postgres error messages can reveal table/
  // column/constraint/function names — logged server-side for diagnosis,
  // never sent to the client verbatim for an unexpected 500.
  if (error) {
    return serverError('letters GET', error, 'Could not load your letters. Try again in a moment.');
  }
  return json({ letters: data ?? [] });
}

// M-03 (security audit): see backend/lib/authed.ts's withCors/corsPreflight.
export const POST = withCors(handlePOST);
export const GET = withCors(handleGET);
export const OPTIONS = corsPreflight;
