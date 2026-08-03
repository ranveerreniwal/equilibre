// ============================================================================
// lib/security.ts — device tamper/jailbreak detection via jail-monkey (free,
// no vendor/subscription — see the Settings/security conversation this was
// requested from). Used by lib/SecurityWarningBanner.tsx to show a gentle,
// dismissible-per-session warning, not a hard block: a false positive
// locking a real user out entirely would be worse than a jailbroken device
// getting a warning it ignores. Relevant here specifically because of the
// PIN Lock / Decoy Vault features (lib/appLock.ts) — those already document
// their own honest limits, and a compromised OS is one more real one.
// ============================================================================

import JailMonkey from 'jail-monkey';

export interface SecurityCheck {
  jailbroken: boolean;
  hookDetected: boolean;
}

// Skipped entirely in dev builds: Metro/Flipper's own debugger attachment
// and the iOS Simulator's unrestricted filesystem both read as "jailbroken"
// to detection libraries like this one — a real false-positive class, not
// a genuine signal, until this is a real release build.
export function checkDeviceSecurity(): SecurityCheck | null {
  if (__DEV__) return null;
  try {
    return {
      jailbroken: JailMonkey.isJailBroken(),
      hookDetected: JailMonkey.hookDetected(),
    };
  } catch {
    return null;
  }
}
