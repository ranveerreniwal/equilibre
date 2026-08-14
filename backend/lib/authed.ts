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
// column) to sending their content to Groq — checked here, against the
// server's own record, rather than trusting a client-supplied flag. Every
// AI-backed route (journal-prompt, weekly-reflection, verification-questions)
// must call this before calling callAI() with anything user-written;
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

// L-03 (security audit): every route reinvented its own error-response shape
// — some stripped the Postgres "extension: " prefix, some passed
// error.message straight through, some logged first and some didn't. These
// two helpers are now the only two shapes a route should return: a
// "badRequest" for something the caller sent that they can fix (the DB's own
// message, prefix stripped, is safe and useful here — it's rejecting THEIR
// input), and a "serverError" for anything else, which never echoes the raw
// DB/exception message to the client (M-01) and always logs it server-side
// with a context tag so it's still diagnosable.
export function badRequest(error: { message: string }): Response {
  return json({ error: error.message.replace(/^.*?:\s*/, '') }, 400);
}

export function serverError(context: string, error: { message: string }, clientMessage: string): Response {
  // Format string kept as a true constant literal ('%s' substitutions, not
  // template-literal interpolation) so neither context nor error.message can
  // ever be misread as a format specifier by util.format, regardless of what
  // either contains — same output, no log-forging surface (Semgrep audit).
  console.error('[%s] %s', context, error.message);
  return json({ error: clientMessage }, 500);
}

// M-03 (security audit): native app calls send no Origin header at all and
// are unaffected either way; the app's own web build calls these routes
// same-origin, which browsers never CORS-check. This only matters for some
// OTHER origin calling in — previously there was no CORS header at all,
// which fails closed (blocked) for every origin, known or not. Explicitly
// allowlisting the app's real web origin preserves that fail-closed default
// for anything NOT on the list, while letting the one origin that's
// actually this app's own web frontend read responses if it ever needs to
// call cross-origin (e.g. a future separate marketing/docs subdomain).
const ALLOWED_ORIGINS = new Set(['https://getequilibre.com']);

function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get('origin');
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'Authorization, Content-Type',
    vary: 'Origin',
  };
}

// Every route exports this directly as its OPTIONS handler for the CORS
// preflight browsers send before a cross-origin GET/POST with an
// Authorization header.
export function corsPreflight(req: Request): Response {
  return new Response(null, { status: 204, headers: corsHeadersFor(req) });
}

// Wraps a route's real GET/POST handler so its actual response also carries
// the matching CORS headers (a preflight passing isn't enough on its own —
// the browser only exposes the real response to JS if IT also has
// Access-Control-Allow-Origin).
export function withCors(handler: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    const res = await handler(req);
    const extra = corsHeadersFor(req);
    if (Object.keys(extra).length === 0) return res;
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  };
}
