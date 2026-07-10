// ============================================================================
// lib/api.ts — client-side caller for our own backend API routes.
// ----------------------------------------------------------------------------
// The API routes (letters, journal-prompt, weekly-reflection, location) expect
// the user's Supabase access token as a Bearer header. This helper attaches it
// and returns parsed JSON, so screens don't repeat the plumbing.
//
// In Expo Router, API routes are served from the same origin as the app, so a
// relative path works in dev and prod.
// ============================================================================

import { supabase } from './supabase';

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiGet<T = any>(path: string): Promise<T> {
  const headers = await authHeader();
  const res = await fetch(path, { headers });
  return res.json();
}

export async function apiPost<T = any>(path: string, body: unknown): Promise<T> {
  const headers = { 'content-type': 'application/json', ...(await authHeader()) };
  const res = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) });
  return res.json();
}
