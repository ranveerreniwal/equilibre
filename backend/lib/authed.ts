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
  | { ok: true; userId: string; db: SupabaseClient }
  | { ok: false; status: number; error: string };

export async function getAuthed(req: Request): Promise<Authed> {
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return { ok: false, status: 401, error: 'Missing bearer token.' };

  const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

  // Client bound to the caller's token → RLS enforced as this user.
  const db = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) {
    return { ok: false, status: 401, error: 'Invalid or expired session.' };
  }
  return { ok: true, userId: data.user.id, db };
}

// Small helper for consistent JSON responses.
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
