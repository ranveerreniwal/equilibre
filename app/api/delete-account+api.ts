// ============================================================================
// app/api/delete-account+api.ts — permanent account deletion.
// ----------------------------------------------------------------------------
// POST with no body. Apple Guideline 5.1.1(v) requires in-app account
// deletion for any app with account creation — this is that.
//
// The caller is authenticated the normal way first (their own bearer token,
// via getAuthed — this is what proves WHO is asking; we never trust a
// client-supplied user id). Only their OWN auth.users row is ever deleted.
//
// Every table in this schema chains back to auth.users via
// `references public.profiles(id) on delete cascade` (profiles itself is
// `references auth.users(id) on delete cascade`) — so one admin.deleteUser
// call cascades through every table this user owns: checkins, journal
// entries, wins, letters, guardian links (both as guardian and as child),
// challenges, goal_reflections, community posts/replies, everything. No
// per-table cleanup needed.
// ============================================================================

import { getAuthed, json } from '../../backend/lib/authed';
import { getAdminClient } from '../../backend/lib/supabaseAdmin';

export async function POST(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  const admin = getAdminClient();
  if (!admin) {
    return json(
      { error: 'Account deletion isn\'t configured on the server yet. Contact support to have your account deleted manually in the meantime.' },
      503,
    );
  }

  const { error } = await admin.auth.admin.deleteUser(authed.userId);
  if (error) return json({ error: error.message }, 500);

  return json({ ok: true });
}
