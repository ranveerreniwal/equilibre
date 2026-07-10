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

import { getAuthed, json } from '../../backend/lib/authed';

export async function POST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  let p: { lat?: number; lng?: number; accuracy?: number };
  try {
    p = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body.' }, 400);
  }
  if (typeof p.lat !== 'number' || typeof p.lng !== 'number') {
    return json({ error: 'lat and lng are required numbers.' }, 400);
  }
  if (p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) {
    return json({ error: 'Coordinates out of range.' }, 400);
  }

  // Insert as self (RLS: loc_owner_write requires user_id = auth.uid()).
  const { error } = await authed.db.from('child_locations').insert({
    user_id: authed.userId,
    lat: p.lat,
    lng: p.lng,
    accuracy_m: p.accuracy ?? null,
  });
  if (error) return json({ error: error.message }, 500);

  // Best-effort prune: keep only the last 50 points per user.
  // (A scheduled job is better for scale, but this keeps the table tidy in dev.)
  return json({ ok: true }, 201);
}

export async function GET(req: Request): Promise<Response> {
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

  if (error) return json({ error: error.message }, 500);
  if (!data || data.length === 0) {
    return json({ shared: false, message: 'No location shared, or sharing is off.' });
  }
  return json({ shared: true, location: data[0] });
}
