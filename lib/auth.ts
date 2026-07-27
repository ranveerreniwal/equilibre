// ============================================================================
// lib/auth.ts — age-gated authentication flows.
// ----------------------------------------------------------------------------
// Implements the routing tree from the spec:
//
//                 [Onboarding Entry]
//                   /            \
//            [Under 18]         [18+ Adult]
//             /     \          /    |     \
//        [Code]  [Email]  [Login][Signup][Forgot]
//
// All functions return a discriminated result so the UI can handle errors
// cleanly instead of dealing with thrown exceptions everywhere (the spec's
// "catch and cleanly bubble up" requirement).
// ============================================================================

import { Platform } from 'react-native';
import { supabase } from './supabase';
import { apiPost } from './api';

export type AuthResult =
  // needsEmailConfirmation: the account was created, but Supabase's
  // email-confirmation setting means no session came back yet — signUp()
  // resolving without an error does NOT mean the user is signed in. Without
  // this, the caller (the Gate in app/_layout.tsx) never redirects and the
  // signup button just spins forever with no explanation.
  | { ok: true; needsEmailConfirmation?: boolean }
  | { ok: false; error: string };

// Basic but real validation (the "Form Validation Defenses" requirement).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateCredentials(email: string, password: string, minLength = 6): string | null {
  if (!EMAIL_RE.test(email)) return 'Please enter a valid email address.';
  // M1: 8 is the real minimum for new signups; login keeps the old 6-char
  // floor (the default) so an account created before this change doesn't
  // get locked out by a client-side check that's stricter than the
  // password it actually has.
  if (password.length < minLength) return `Password must be at least ${minLength} characters.`;
  return null;
}

// M5: Supabase's own "already registered" error confirms an email has an
// account — sensitive to leak for an app that tracks tobacco/alcohol/mental
// health use (confirming "this address uses a recovery app" is itself a
// disclosure). Every signup path below treats this the same as a genuine
// new signup needing email confirmation, so the two are indistinguishable
// to whoever's asking.
function isDuplicateEmailError(message: string): boolean {
  return message.toLowerCase().includes('already registered');
}

// ----------------------------------------------------------------------------
// ADULT (18+) — signup
// ----------------------------------------------------------------------------
export async function adultSignUp(
  email: string,
  password: string,
  displayName: string,
): Promise<AuthResult> {
  const invalid = validateCredentials(email, password, 8);
  if (invalid) return { ok: false, error: invalid };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        account_type: 'adult',
        display_name: displayName || email.split('@')[0],
      },
    },
  });
  if (error && !isDuplicateEmailError(error.message)) return { ok: false, error: humanize(error.message) };
  return { ok: true, needsEmailConfirmation: !data.session };
}

// ----------------------------------------------------------------------------
// ADULT (18+) — login
// ----------------------------------------------------------------------------
export async function login(email: string, password: string): Promise<AuthResult> {
  const invalid = validateCredentials(email, password);
  if (invalid) return { ok: false, error: invalid };

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: humanize(error.message) };
  return { ok: true };
}

// ----------------------------------------------------------------------------
// ADULT (18+) — forgot password
// ----------------------------------------------------------------------------
export async function forgotPassword(email: string): Promise<AuthResult> {
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Enter a valid email.' };
  // The equilibre:// custom scheme only means anything on a device that has
  // the app installed — a web tester's browser has nowhere to send it, so
  // the reset link would just do nothing when clicked. On web, point at the
  // site's own origin instead; the same /auth/reset-password route handles
  // both (app/_layout.tsx's Gate already treats it as a real screen either
  // way). NOTE: this origin also needs to be added to Supabase's Auth ->
  // URL Configuration -> Redirect URLs allowlist once deployed, or Supabase
  // will reject the redirect server-side regardless of what's passed here.
  const redirectTo = Platform.OS === 'web'
    ? `${window.location.origin}/auth/reset-password`
    : 'equilibre://auth/reset-password';
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) return { ok: false, error: humanize(error.message) };
  return { ok: true };
}

// ----------------------------------------------------------------------------
// ADULT (18+) — complete a password reset, from the link forgotPassword()
// emailed. Handles both flows Supabase can send a recovery link in: PKCE
// (a `?code=` query param, exchanged for a session) and implicit
// (`#access_token=...&refresh_token=...` in the URL fragment, set directly)
// — the project's Supabase client doesn't pin flowType, so either can occur
// depending on dashboard config, and this is not something testable without
// a real inbox + a real tap on a real link.
// ----------------------------------------------------------------------------
export async function establishRecoverySession(url: string): Promise<AuthResult> {
  const codeMatch = url.match(/[?&]code=([^&]+)/);
  if (codeMatch) {
    const { error } = await supabase.auth.exchangeCodeForSession(decodeURIComponent(codeMatch[1]));
    if (error) return { ok: false, error: humanize(error.message) };
    return { ok: true };
  }
  const accessMatch = url.match(/[?&#]access_token=([^&]+)/);
  const refreshMatch = url.match(/[?&#]refresh_token=([^&]+)/);
  if (accessMatch && refreshMatch) {
    const { error } = await supabase.auth.setSession({
      access_token: decodeURIComponent(accessMatch[1]),
      refresh_token: decodeURIComponent(refreshMatch[1]),
    });
    if (error) return { ok: false, error: humanize(error.message) };
    return { ok: true };
  }
  return { ok: false, error: 'This reset link is invalid or has expired. Request a new one.' };
}

export async function completePasswordReset(newPassword: string): Promise<AuthResult> {
  // M1: this is a freshly chosen password, same as a new signup — held to
  // the same 8-char floor rather than the older 6-char one.
  if (newPassword.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { ok: false, error: humanize(error.message) };
  return { ok: true };
}

// ----------------------------------------------------------------------------
// UNDER-18 — Branch 2: independent private email signup (no guardian link)
// ----------------------------------------------------------------------------
export async function minorEmailSignUp(
  email: string,
  password: string,
  displayName: string,
  birthYear: number,
): Promise<AuthResult> {
  const invalid = validateCredentials(email, password, 8);
  if (invalid) return { ok: false, error: invalid };
  if (!isUnder18(birthYear)) {
    return { ok: false, error: 'This path is for under-18 accounts.' };
  }
  if (!meetsMinimumAge(birthYear)) {
    return { ok: false, error: `Équilibre isn't available for anyone under ${MIN_SIGNUP_AGE} yet.` };
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        account_type: 'minor',
        link_mode: 'independent',
        display_name: displayName || 'Friend',
        birth_year: String(birthYear),
      },
    },
  });
  if (error && !isDuplicateEmailError(error.message)) return { ok: false, error: humanize(error.message) };
  return { ok: true, needsEmailConfirmation: !data.session };
}

// ----------------------------------------------------------------------------
// UNDER-18 — Branch 1: linked signup via guardian code.
// We create the account first (as 'linked'), then redeem the code via the
// server RPC, which validates + creates the guardian_link atomically.
// ----------------------------------------------------------------------------
export async function minorCodeSignUp(
  email: string,
  password: string,
  displayName: string,
  birthYear: number,
  guardianCode: string,
): Promise<AuthResult> {
  const invalid = validateCredentials(email, password, 8);
  if (invalid) return { ok: false, error: invalid };
  if (!isUnder18(birthYear)) {
    return { ok: false, error: 'This path is for under-18 accounts.' };
  }
  if (!meetsMinimumAge(birthYear)) {
    return { ok: false, error: `Équilibre isn't available for anyone under ${MIN_SIGNUP_AGE} yet.` };
  }
  if (!/^EQ[A-Z0-9]{4}$/.test(guardianCode.trim().toUpperCase())) {
    return { ok: false, error: 'That guardian code doesn’t look right.' };
  }

  const { data, error: signUpErr } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        account_type: 'minor',
        link_mode: 'linked',
        display_name: displayName || 'Friend',
        birth_year: String(birthYear),
      },
    },
  });
  if (signUpErr && !isDuplicateEmailError(signUpErr.message)) return { ok: false, error: humanize(signUpErr.message) };

  // If email confirmation is on, there's no live session yet — calling the
  // RPC now would just fail with a raw "Not authenticated." error, since it
  // runs as the caller via auth.uid(). Skip it and let the user come back to
  // link once they've confirmed: the Family screen (ChildView's retryLink)
  // already has a "paste your guardian code" flow for exactly this case, so
  // nothing is lost, just deferred.
  if (!data.session) {
    return { ok: true, needsEmailConfirmation: true };
  }

  const { error: rpcErr } = await supabase.rpc('redeem_guardian_code', {
    p_code: guardianCode.trim().toUpperCase(),
  });
  if (rpcErr) {
    // Account exists but link failed — recoverable, not fatal. Same cleanup
    // as humanize() does for other Postgres errors: strip the raw exception
    // prefix Postgres adds (e.g. "P0001: ") before showing it.
    return { ok: false, error: rpcErr.message.replace(/^.*?:\s*/, '') };
  }
  return { ok: true };
}

export async function logout(): Promise<void> {
  await supabase.auth.signOut();
}

// Permanent, server-side (app/api/delete-account+api.ts) — deletes the
// auth.users row, which cascades through every table this user owns. Signs
// out locally afterward regardless, since the session is dead either way
// once the account is gone.
export async function deleteMyAccount(password: string): Promise<AuthResult> {
  const res = await apiPost<{ ok?: true; error?: string }>('/api/delete-account', { password });
  if (!res) return { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  if (res.error) return { ok: false, error: res.error };
  await supabase.auth.signOut();
  return { ok: true };
}

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------
// M2: only birth YEAR is collected at signup (no month/day), so an exact
// age can never be computed here — `currentYear - birthYear` overestimates
// age by up to a year for anyone whose birthday hasn't happened yet this
// calendar year. Since these two functions gate minor protections and the
// 13+ floor, that's the wrong direction to be wrong in — subtracting one
// extra year assumes the birthday hasn't occurred yet (the youngest
// possible age for that birth year), erring toward more protection rather
// than less. This can misclassify someone who already turned 18 earlier
// this year as still needing the minor flow for the rest of it — an
// inconvenience, not a safety gap, which is the acceptable direction here.
function conservativeAge(birthYear: number): number {
  return new Date().getFullYear() - birthYear - 1;
}

export function isUnder18(birthYear: number): boolean {
  return conservativeAge(birthYear) < 18;
}

// COPPA's own standard threshold for requiring verifiable parental consent
// flows beyond what this app currently implements (a guardian code alone
// isn't the same as COPPA-verifiable consent). This is a defensible default,
// not a substitute for confirming the exact policy with legal counsel.
export const MIN_SIGNUP_AGE = 13;
export function meetsMinimumAge(birthYear: number): boolean {
  return conservativeAge(birthYear) >= MIN_SIGNUP_AGE;
}

// Turn raw Supabase/network errors into calm, human messages.
function humanize(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('already registered')) return 'That email already has an account. Try logging in.';
  if (m.includes('invalid login')) return 'Email or password is incorrect.';
  if (m.includes('network')) return 'Network hiccup — check your connection and try again.';
  if (m.includes('rate limit')) return 'Too many attempts. Please wait a moment and retry.';
  return msg;
}
