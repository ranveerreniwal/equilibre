// ============================================================================
// backend/lib/supabaseAdmin.ts — server-side Supabase admin client.
// ----------------------------------------------------------------------------
// This module runs ONLY on the server (Expo API routes). The service-role key
// is read from a SERVER env var (no EXPO_PUBLIC_ prefix, never bundled into
// the client app) and bypasses RLS entirely — only ever use it for operations
// that genuinely need to act outside a user's own RLS scope, like deleting
// their auth.users row (something a normal anon-key/RLS-scoped client can
// never do, by design).
//
// When you have your service-role key (Supabase dashboard -> Project
// Settings -> API -> service_role), set:
//
//     SUPABASE_SERVICE_ROLE_KEY=eyJ...
//
// in your server environment. Until then, getAdminClient() returns null and
// callers return a clear "not configured" result instead of throwing — same
// pattern as backend/lib/claude.ts's callAnthropic().
// ============================================================================

import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cached: SupabaseClient | null | undefined;

export function getAdminClient(): SupabaseClient | null {
  if (cached !== undefined) return cached;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    cached = null;
    return null;
  }
  cached = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
