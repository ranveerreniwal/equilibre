// ============================================================================
// app/api/location+api.ts — consent-gated location sharing.
// ----------------------------------------------------------------------------
// SAFETY MODEL (important): location sharing for a minor is opt-in and OFF by
// default. It only works when the CHILD has set share_location = true on their
// guardian link. There is no covert mode. The child can revoke at any time from
// their own settings, which flips the flag and immediately cuts guardian reads
// (enforced by RLS in migration 0003).
//
//   POST { lat, lng, accuracy? }         -> child records own position
//   GET  ?childId=<uuid>                 -> guardian reads child's latest
//                                           (RLS returns nothing unless shared)
// ============================================================================

import { getAuthed, json, readJsonWithLimit, badRequest, serverError, withCors, corsPreflight } from '../lib/authed';

async function handlePOST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  // H-07 (security audit): no size cap meant an oversized body got fully
  // parsed before record_location()'s own rate limiting ever ran — the
  // payload is always tiny (lat/lng/accuracy), so a generous cap is a pure
  // DoS guard, not a real functional constraint.
  const pResult = await readJsonWithLimit<{ lat?: number; lng?: number; accuracy?: number }>(req, 1024);
  if (!pResult.ok) return json({ error: pResult.error }, pResult.status);
  const p = pResult.data;
  if (typeof p.lat !== 'number' || typeof p.lng !== 'number') {
    return json({ error: 'lat and lng are required numbers.' }, 400);
  }
  if (p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) {
    return json({ error: 'Coordinates out of range.' }, 400);
  }

  // record_location() (migration 0038) inserts as self, rate-limits writes,
  // and prunes to the last 50 points per user, all atomically — the raw
  // table has no client-facing INSERT policy anymore.
  const { error } = await authed.db.rpc('record_location', {
    p_lat: p.lat,
    p_lng: p.lng,
    p_accuracy: p.accuracy ?? null,
  });
  if (error) return badRequest(error);

  return json({ ok: true }, 201);
}

async function handleGET(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  const url = new URL(req.url);
  const childId = url.searchParams.get('childId');
  if (!childId) return json({ error: 'childId query param required.' }, 400);

  // RLS decides visibility: loc_guardian_read returns rows ONLY if the child's
  // share_location flag is true for this guardian. If not shared, data is empty
  // and we return a clear, non-leaky message.
  const { data, error } = await authed.db
    .from('child_locations')
    .select('lat, lng, accuracy_m, captured_at')
    .eq('user_id', childId)
    .order('captured_at', { ascending: false })
    .limit(1);

  // M-01 (security audit): don't leak raw Postgres error detail to clients.
  if (error) {
    return serverError('location GET', error, 'Could not load location right now.');
  }
  if (!data || data.length === 0) {
    return json({ shared: false, message: 'No location shared, or sharing is off.' });
  }
  return json({ shared: true, location: data[0] });
}

// M-03 (security audit): see backend/lib/authed.ts's withCors/corsPreflight.
export const POST = withCors(handlePOST);
export const GET = withCors(handleGET);
export const OPTIONS = corsPreflight;
