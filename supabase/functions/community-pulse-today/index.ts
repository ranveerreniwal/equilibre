// ============================================================================
// supabase/functions/community-pulse-today/index.ts — task #322, migrating
// community_pulse_today() (migration 0081) off Postgres to an Edge Function.
// ----------------------------------------------------------------------------
// Same reasoning as suggested-trade-price/index.ts: this is a read-only,
// no-lock aggregate, so it's safe to move — unlike anything in this schema
// that uses pg_advisory_xact_lock or `for update`, which must stay a single
// Postgres transaction to remain race-safe.
//
// Deliberately aggregate-only, same anonymity posture the original function
// documented: a single count across ALL users for today, never a per-user
// breakdown. "Moments of focus" = today's real check-ins + real completed
// challenges, UTC day.
//
// Reads bypass RLS via the service-role client (mirroring the original
// `security definer`) since this is a cross-user aggregate; the caller
// still must be a real authenticated user, checked below before the
// privileged read runs.
// ============================================================================

import { createClient } from 'jsr:@supabase/supabase-js@2';

Deno.serve(async (req: Request) => {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Not authenticated.' }), { status: 401 });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const authClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await authClient.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Not authenticated.' }), { status: 401 });
    }

    const db = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const dayStartIso = dayStart.toISOString();

    const [{ count: checkins }, { count: challenges }] = await Promise.all([
      db.from('checkins').select('*', { count: 'exact', head: true }).gte('created_at', dayStartIso),
      db.from('challenges').select('*', { count: 'exact', head: true }).gte('completed_at', dayStartIso),
    ]);

    const pulse = (checkins ?? 0) + (challenges ?? 0);

    return new Response(JSON.stringify({ pulse }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Internal error.' }), { status: 500 });
  }
});
