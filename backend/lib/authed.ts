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

// Whether this user has actually consented (migration 0055's ai_data_consent
// column) to sending their content to Anthropic — checked here, against the
// server's own record, rather than trusting a client-supplied flag. Every
// AI-backed route (journal-prompt, weekly-reflection, verification-questions)
// must call this before calling callAnthropic() with anything user-written;
// a false/error result should always fall through to that route's own
// non-AI template, never a bare error, so a consent check failure can't
// itself break the feature for someone who HAS consented.
export async function hasAiConsent(authed: Extract<Authed, { ok: true }>): Promise<boolean> {
  const { data } = await authed.db.from('profiles').select('ai_data_consent').eq('id', authed.userId).single();
  return data?.ai_data_consent === true;
}

// M7: Content-Length is a client-supplied header — a caller can send a small
// or absent Content-Length while actually streaming a much larger body, and
// req.json() itself has no size limit of its own. This enforces the cap
// against the real bytes received, not the header's claim about them.
export type BodyReadResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string };

export async function readJsonWithLimit<T = unknown>(req: Request, maxBytes: number): Promise<BodyReadResult<T>> {
  if (!req.body) {
    try {
      return { ok: true, data: (await req.json()) as T };
    } catch {
      return { ok: false, status: 400, error: 'Invalid JSON body.' };
    }
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, status: 413, error: 'Request too large.' };
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(combined)) as T };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON body.' };
  }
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
