// ============================================================================
// supabase/functions/suggested-trade-price/index.ts — task #322, migrating
// suggested_trade_price() (migration 0083) off Postgres to an Edge Function.
// ----------------------------------------------------------------------------
// Deliberately NOT a candidate for keeping in Postgres-only territory: this
// is a stable, read-only computation with no writes and no locking — unlike
// award_xp_for_reason/accept_trade_offer/join_guild and everything else in
// this schema that uses pg_advisory_xact_lock or `for update` row locks to
// stay race-safe inside a single transaction. Those stay exactly where they
// are; moving a lock-dependent RPC out to a network-hop Edge Function would
// break the single-transaction atomicity that makes them safe, which is the
// risk flagged before this migration task was scoped. This function and
// community-pulse-today are the two RPCs in this schema that are safe to
// move because they never touch a lock in the first place.
//
// Same formula as the Postgres function it replaces (0083's
// suggested_trade_price): a species' tier base price adjusted by the ratio
// of open want-offers (demand) to how many of that species exist right now
// (supply), clamped to 0.5x-3x base.
//
// Reads bypass RLS via the service-role client (mirroring the original
// function's `security definer`) since demand/supply are cross-user
// aggregates — RLS on trade_offers/user_pets is per-owner, so a
// caller-JWT-scoped client would only ever see the caller's own rows and
// silently compute a wrong (too-low) number. The caller is still required
// to be a real authenticated user (checked below via their own JWT before
// the privileged read runs) — same `grant execute ... to authenticated`
// gate the original SQL function had, just enforced in code here instead
// of by GRANT.
// ============================================================================

import { createClient } from 'jsr:@supabase/supabase-js@2';

const TIER_BASE_PRICE: Record<string, number> = {
  common: 50,
  uncommon: 90,
  rare: 150,
  ultra_rare: 250,
  legendary: 400,
};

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

    const body = await req.json().catch(() => null);
    const speciesKey = body?.species_key;
    if (typeof speciesKey !== 'string' || !speciesKey) {
      return new Response(JSON.stringify({ error: 'species_key is required.' }), { status: 400 });
    }

    const db = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const { data: speciesRow } = await db
      .from('pet_species')
      .select('rarity_tier')
      .eq('species_key', speciesKey)
      .maybeSingle();
    const base = speciesRow ? TIER_BASE_PRICE[speciesRow.rarity_tier] : undefined;
    if (!base) {
      return new Response(JSON.stringify({ error: `Unknown species: ${speciesKey}` }), { status: 400 });
    }

    const [{ count: demand }, { count: supply }] = await Promise.all([
      db.from('trade_offers').select('*', { count: 'exact', head: true })
        .eq('status', 'open').eq('want_species', speciesKey),
      db.from('user_pets').select('*', { count: 'exact', head: true })
        .eq('species_key', speciesKey),
    ]);

    const ratio = ((demand ?? 0) + 1) / ((supply ?? 0) + 1);
    const price = Math.max(
      Math.round(base * 0.5),
      Math.min(Math.round(base * 3), Math.round(base * ratio)),
    );

    return new Response(JSON.stringify({ price }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Internal error.' }), { status: 500 });
  }
});
