// ============================================================================
// lib/mfa.ts — 2FA via Supabase Auth's built-in MFA (TOTP), not custom
// infra. Supabase also returns a QR code (factor.totp.qr_code, an SVG
// string) but the installed react-native-svg version here doesn't export
// SvgXml from its main entry point (only from a deep lib/ subpath, which is
// fragile to depend on) — app/settings.tsx shows the secret key for manual
// entry instead, which every authenticator app accepts and needs no extra
// rendering dependency at all.
// ----------------------------------------------------------------------------
// Assurance levels: signing in with just a password gets 'aal1'. A verified
// TOTP factor means the NEXT level required is 'aal2' — until a challenge is
// completed, the session exists but isn't fully authenticated yet. Gate
// (app/_layout.tsx) checks needsMfaChallenge() the same way it already
// checks session/onboarding, and routes to app/auth/mfa-challenge.tsx
// instead of /tabs until it resolves.
// ============================================================================

import { supabase } from './supabase';

export interface EnrollResult { factorId: string; secret: string; }

export async function getMfaStatus(): Promise<{ enrolled: boolean; factorId: string | null }> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) return { enrolled: false, factorId: null };
  const verified = data.totp.find((f) => f.status === 'verified');
  return { enrolled: !!verified, factorId: verified?.id ?? null };
}

export async function needsMfaChallenge(): Promise<boolean> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) return false;
  return data.currentLevel === 'aal1' && data.nextLevel === 'aal2';
}

// Enrolling a SECOND factor while one is already verified would leave stale
// unverified factors around — clear any non-verified TOTP factor first so a
// user who abandoned a previous enrollment can always cleanly retry.
export async function enrollMfa(): Promise<{ ok: true; data: EnrollResult } | { ok: false; error: string }> {
  const { data: existing } = await supabase.auth.mfa.listFactors();
  const stale = existing?.totp.find((f) => f.status !== 'verified');
  if (stale) await supabase.auth.mfa.unenroll({ factorId: stale.id });

  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { factorId: data.id, secret: data.totp.secret } };
}

export async function confirmMfaEnrollment(factorId: string, code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({ factorId });
  if (chErr || !challenge) return { ok: false, error: chErr?.message ?? 'Could not start verification.' };
  const { error: verErr } = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.id, code });
  if (verErr) return { ok: false, error: 'That code didn\'t match — check your authenticator app and try again.' };
  return { ok: true };
}

export async function disableMfa(factorId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// Used by app/auth/mfa-challenge.tsx after a password sign-in when
// needsMfaChallenge() is true.
export async function verifyMfaChallenge(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: factors, error: listErr } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp.find((f) => f.status === 'verified');
  if (listErr || !factor) return { ok: false, error: 'No verified authenticator found.' };

  const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({ factorId: factor.id });
  if (chErr || !challenge) return { ok: false, error: chErr?.message ?? 'Could not start verification.' };

  const { error: verErr } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: challenge.id, code });
  if (verErr) return { ok: false, error: 'Incorrect code — check your authenticator app and try again.' };
  return { ok: true };
}
