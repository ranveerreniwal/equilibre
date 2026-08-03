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
import { getAuthed, json, readJsonWithLimit, serverError, withCors, corsPreflight } from '../lib/authed';
import { getAdminClient } from '../lib/supabaseAdmin';

async function handlePOST(req: Request): Promise<Response> {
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

  // M-02 (security audit): this route had no rate limit of its own — every
  // other sensitive write path in this schema (guardian codes, location,
  // content) has one. Bails out here, before reading the body or touching
  // the admin SDK, if the caller's already made 3 attempts in the last hour.
  const { error: rateLimitError } = await authed.db.rpc('check_account_deletion_rate_limit');
  if (rateLimitError) return json({ error: rateLimitError.message }, 429);

  // H-06 (security audit): this used to call req.json() directly with no
  // size cap, unlike letters+api.ts (64KB) and verification-questions+api.ts
  // (16KB) — a multi-megabyte body could exhaust server memory during
  // parsing, before the password check even runs, on the one route that's
  // truly irreversible.
  const bodyResult = await readJsonWithLimit<{ password?: string }>(req, 1024);
  if (!bodyResult.ok) return json({ error: bodyResult.error }, bodyResult.status);
  const body = bodyResult.data;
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

  // M-11 (security audit): every other irreversible/security-relevant action
  // in this schema has a dedicated audit trail; account deletion — the most
  // irreversible of all — had none. Best-effort: a logging failure here must
  // never block a deletion the user is otherwise entitled to, so its own
  // error (if any) is deliberately not checked.
  await authed.db.rpc('log_security_event', { p_action: 'account_deletion_requested' });

  const { error } = await admin.auth.admin.deleteUser(authed.userId);
  // M-01 (security audit): don't leak raw admin-SDK error detail to clients.
  if (error) {
    return serverError('delete-account', error, 'Could not delete your account right now. Try again in a moment.');
  }

  return json({ ok: true });
}

// M-03 (security audit): see backend/lib/authed.ts's withCors/corsPreflight.
export const POST = withCors(handlePOST);
export const OPTIONS = corsPreflight;
