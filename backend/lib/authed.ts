// ============================================================================
// backend/lib/authed.ts — resolve the calling user inside an API route.
// ----------------------------------------------------------------------------
// The client sends its Supabase access token as a Bearer header. We create a
// per-request Supabase client bound to that token, so every query the route
// makes runs AS THAT USER and is subject to the same Row Level Security we
// defined in the migrations. This means the backend cannot accidentally leak
// data the user isn't allowed to see — RLS still applies.
// ============================================================================

import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type Authed =
  | { ok: true; userId: string; email: string | null; db: SupabaseClient }
  | { ok: false; status: number; error: string };

export async function getAuthed(req: Request): Promise<Authed> {
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return { ok: false, status: 401, error: 'Missing bearer token.' };

  // Was `process.env.X!` — if either var were ever actually missing, this
  // silently built a client with `undefined` as its URL/key, which then
  // fails deep inside supabase-js with a cryptic network/parse error instead
  // of a clear message pointing at the real cause.
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    return { ok: false, status: 500, error: 'Server is misconfigured (missing Supabase environment variables).' };
  }

  // Client bound to the caller's token → RLS enforced as this user.
  const db = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) {
    return { ok: false, status: 401, error: 'Invalid or expired session.' };
  }
  return { ok: true, userId: data.user.id, email: data.user.email ?? null, db };
}

// Small helper for consistent JSON responses. Adds a few defense-in-depth
// response headers that were missing entirely before (M8) — this app's API
// responses are always JSON consumed by its own client, never rendered as
// HTML, but there's no reason not to say so explicitly.
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'strict-transport-security': 'max-age=63072000; includeSubDomains',
    },
  });
}
