// ============================================================================
// lib/auth.ts — authentication flows.
// ----------------------------------------------------------------------------
// Sign In and Sign Up are the top-level split (app/auth/index.tsx), not age —
// age only matters for account creation (minor protections, optional
// guardian linking), never for signing into an account that already exists:
//
//                    [Entry]
//                   /        \
//            [Sign In]      [Sign Up]
//           /    |          /        \
//      [Login][Forgot] [Below 18]  [Above 18]
//                       /      \         \
//                  [Email]  [+Code]    [Email]
//
// A guardian code (redeem_guardian_code, migration 0032+) is a single-use,
// 7-day-expiring link token, not a durable credential — it only ever makes
// sense as an optional field at account-creation time (minorCodeSignUp),
// never as its own sign-in method.
//
// All functions return a discriminated result so the UI can handle errors
// cleanly instead of dealing with thrown exceptions everywhere (the spec's
// "catch and cleanly bubble up" requirement).
// ============================================================================

import { Platform } from 'react-native';
import { supabase } from './supabase';
import { apiPost } from './api';
import { clearOfflineQueue } from './offlineQueue';
import { unregisterPushToken } from './notifications';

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

// enforceComplexity: only ever passed true from the three signup paths
// below (each already passes minLength=8 explicitly) — login() keeps the
// old lenient 6-char, no-complexity floor so an account created before this
// change (or before the 8-char minimum itself) never gets locked out by a
// client-side check stricter than the password it actually has.
function validateCredentials(email: string, password: string, minLength = 6, enforceComplexity = false): string | null {
  if (!EMAIL_RE.test(email)) return 'Please enter a valid email address.';
  if (password.length < minLength) return `Password must be at least ${minLength} characters.`;
  if (enforceComplexity) {
    if (!/[a-z]/.test(password)) return 'Password must include a lowercase letter.';
    if (!/[A-Z]/.test(password)) return 'Password must include an uppercase letter.';
    if (!/[0-9]/.test(password)) return 'Password must include a number.';
  }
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

// Where Supabase sends the user after they tap the confirmation link in
// their email. Without this, signUp() falls back to the project's default
// Site URL (Supabase dashboard default: http://localhost:3000) — a dead
// end that has nothing to do with this app.
//
// Deliberately NOT the equilibre:// custom scheme, even from the native
// app — a scheme link does nothing when the email is opened somewhere
// other than the device with the app installed (a Mac's mail client, a
// different phone), which is exactly the ordinary case of "signed up on
// my phone, checking email on my laptop." The deployed web build (same
// codebase, via Expo web) renders the exact same screen and works
// identically everywhere a browser does, so it's the one redirect target
// that's actually reliable regardless of where the email gets opened.
// Same caveat either way: this origin also needs to be added to
// Supabase's Auth -> URL Configuration -> Redirect URLs allowlist, or
// Supabase rejects the redirect server-side regardless of what's passed
// here.
const WEB_ORIGIN = 'https://getequilibre.com';

function confirmationRedirectTo(): string {
  return Platform.OS === 'web'
    ? `${window.location.origin}/auth/confirmed`
    : `${WEB_ORIGIN}/auth/confirmed`;
}

// ----------------------------------------------------------------------------
// ADULT (18+) — signup
// ----------------------------------------------------------------------------
export async function adultSignUp(
  email: string,
  password: string,
  displayName: string,
  dataConsent: boolean,
): Promise<AuthResult> {
  const invalid = validateCredentials(email, password, 8, true);
  if (invalid) return { ok: false, error: invalid };
  // Defense in depth — the signup screen already disables the button until
  // this is checked, same as the Terms/Privacy `agreed` checkbox, but this
  // is the one that actually gets recorded server-side (handle_new_user()),
  // so it's worth a real check here too rather than trusting the UI alone.
  if (!dataConsent) return { ok: false, error: 'Please consent to data collection to continue.' };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        account_type: 'adult',
        display_name: displayName || email.split('@')[0],
        data_collection_consent: 'true',
      },
      emailRedirectTo: confirmationRedirectTo(),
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
  // Same reasoning as confirmationRedirectTo() above — the equilibre://
  // scheme only means anything on the exact device that has the app
  // installed, which isn't a safe assumption for where an email gets
  // opened. The deployed web build's /auth/reset-password route renders
  // the same real screen and works from any browser. NOTE: this origin
  // also needs to be added to Supabase's Auth -> URL Configuration ->
  // Redirect URLs allowlist, or Supabase rejects the redirect
  // server-side regardless of what's passed here.
  const redirectTo = Platform.OS === 'web'
    ? `${window.location.origin}/auth/reset-password`
    : `${WEB_ORIGIN}/auth/reset-password`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) return { ok: false, error: humanize(error.message) };
  return { ok: true };
}

// ----------------------------------------------------------------------------
// ADULT (18+) — complete a password reset, from the link forgotPassword()
// emailed. lib/supabase.ts now pins flowType: 'pkce' (M-05/L-12, security
// audit), so the `?code=` branch below is the one that actually fires; the
// `#access_token=...&refresh_token=...` fragment branch is kept as a
// fallback for any link issued before that change or outside this client's
// control, and this is not something testable without a real inbox + a
// real tap on a real link.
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
  // the same 8-char floor rather than the older 6-char one, and (mandatory
  // password restrictions, Aug 2026) the same complexity bar as signup too.
  if (newPassword.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  if (!/[a-z]/.test(newPassword)) return { ok: false, error: 'Password must include a lowercase letter.' };
  if (!/[A-Z]/.test(newPassword)) return { ok: false, error: 'Password must include an uppercase letter.' };
  if (!/[0-9]/.test(newPassword)) return { ok: false, error: 'Password must include a number.' };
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
  dataConsent: boolean,
): Promise<AuthResult> {
  const invalid = validateCredentials(email, password, 8, true);
  if (invalid) return { ok: false, error: invalid };
  if (!isUnder18(birthYear)) {
    return { ok: false, error: 'This path is for under-18 accounts.' };
  }
  if (!meetsMinimumAge(birthYear)) {
    return { ok: false, error: `Équilibre isn't available for anyone under ${MIN_SIGNUP_AGE} yet.` };
  }
  if (!dataConsent) return { ok: false, error: 'Please consent to data collection to continue.' };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        account_type: 'minor',
        link_mode: 'independent',
        display_name: displayName || 'Friend',
        birth_year: String(birthYear),
        data_collection_consent: 'true',
      },
      emailRedirectTo: confirmationRedirectTo(),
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
  dataConsent: boolean,
): Promise<AuthResult> {
  const invalid = validateCredentials(email, password, 8, true);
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
  if (!dataConsent) return { ok: false, error: 'Please consent to data collection to continue.' };

  const { data, error: signUpErr } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        account_type: 'minor',
        link_mode: 'linked',
        display_name: displayName || 'Friend',
        birth_year: String(birthYear),
        data_collection_consent: 'true',
      },
      emailRedirectTo: confirmationRedirectTo(),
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
  // Drop any not-yet-synced offline queue items BEFORE signing out — see
  // lib/offlineQueue.ts's clearOfflineQueue() header for why a pending item
  // must never survive to replay under a different signed-in account.
  await clearOfflineQueue();
  // Same reasoning, different resource: a push token left registered under
  // this account would keep receiving this account's server-driven pushes
  // (friend check-ins, trade offer updates) on a device someone else signs
  // into next. Best-effort and BEFORE signOut() — it needs the still-active
  // session to identify which token row is "mine" to remove.
  await unregisterPushToken().catch(() => {});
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
  // L-01 (security audit): every signup call site already guards this exact
  // error with isDuplicateEmailError() before ever reaching humanize(), so
  // this branch is dead code in practice today — kept here anyway as a
  // fallback that matches M5's same anti-enumeration intent instead of
  // contradicting it, in case a future signup path ever calls humanize()
  // without that guard.
  if (m.includes('already registered')) return 'Something went wrong creating your account. Please try again.';
  if (m.includes('invalid login')) return 'Email or password is incorrect.';
  if (m.includes('network')) return 'Network hiccup — check your connection and try again.';
  if (m.includes('rate limit')) return 'Too many attempts. Please wait a moment and retry.';
  // Native bug-hunt finding (Aug 2026): a malformed/unexpected auth response
  // (e.g. a 500 whose body Supabase's client can't parse as its usual JSON
  // error shape) can produce an AuthError whose .message is a raw dump of
  // the underlying fetch Response — status, headers, Set-Cookie, trace IDs.
  // Falling through to `return msg` put that verbatim on screen. None of
  // the patterns above are unbounded/attacker-influenced, so only THIS
  // final fallback needs a length+shape guard: anything that doesn't read
  // like a short, human-authored sentence gets a generic message instead.
  if (msg.length > 160 || /[{}<>]|\r|\n/.test(msg)) return 'Something went wrong. Please try again.';
  return msg;
}
