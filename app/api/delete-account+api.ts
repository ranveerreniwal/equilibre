// ============================================================================
// app/api/delete-account+api.ts — permanent account deletion.
// ----------------------------------------------------------------------------
// POST { password: string }. Apple Guideline 5.1.1(v) requires in-app account
// deletion for any app with account creation — this is that.
//
// The caller is authenticated the normal way first (their own bearer token,
// via getAuthed — this is what proves WHO is asking; we never trust a
// client-supplied user id). Only their OWN auth.users row is ever deleted.
//
// A valid bearer token alone used to be sufficient to delete the account —
// meaning a stolen/leaked session token (device compromise, network
// interception, a copy-pasted debug log) could permanently destroy the
// account with nothing else required. This now re-verifies the account's
// own password before proceeding, the same way a bank or email provider
// requires a fresh credential check before an irreversible action, even
// with a valid session already active.
//
// Every table in this schema chains back to auth.users via
// `references public.profiles(id) on delete cascade` (profiles itself is
// `references auth.users(id) on delete cascade`) — so one admin.deleteUser
// call cascades through every table this user owns: checkins, journal
// entries, wins, letters, guardian links (both as guardian and as child),
// challenges, goal_reflections, community posts/replies, everything. No
// per-table cleanup needed.
// ============================================================================

import { createClient } from '@supabase/supabase-js';
import { getAuthed, json } from '../../backend/lib/authed';
import { getAdminClient } from '../../backend/lib/supabaseAdmin';

export async function POST(req: Request): Promise<Response> {
  // M6: basic CSRF defense-in-depth for a destructive, state-changing route.
  // A same-origin request either omits Origin or sends one matching the
  // request's own host; a cross-site form/fetch forging this POST from
  // another page would send that page's origin instead. Native app calls
  // have no browser and no Origin header at all, so they're unaffected.
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) {
    return json({ error: 'Request origin not allowed.' }, 403);
  }

  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  let body: { password?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid request body.' }, 400);
  }
  if (!body.password || !authed.email) {
    return json({ error: 'Password confirmation is required.' }, 400);
  }

  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    return json({ error: 'Server is misconfigured.' }, 500);
  }

  // Fresh, unrelated client — re-verifying a password has nothing to do with
  // the caller's existing session token, on purpose: this is the whole point
  // of the check (prove the password, not just possession of a token).
  const verifyClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: verifyError } = await verifyClient.auth.signInWithPassword({
    email: authed.email,
    password: body.password,
  });
  if (verifyError) {
    return json({ error: 'Incorrect password.' }, 401);
  }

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
