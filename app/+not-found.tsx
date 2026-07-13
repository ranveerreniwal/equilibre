// ============================================================================
// app/+not-found.tsx — Expo Router's catch-all for any unmatched route.
// ----------------------------------------------------------------------------
// Without this file, an unmatched route (the bare "/" on a cold launch —
// there's no app/index.tsx — or a stale/invalid deep link) rendered Expo
// Router's built-in "Unmatched Route" screen and stayed there forever: the
// root Gate's redirects (app/_layout.tsx) only ever fire off /auth or
// /onboarding, so a signed-in, already-onboarded user landing here had no
// path back into the app at all. This immediately redirects to /tabs, and
// the Gate's own session check takes it from there (bouncing to /auth first
// if signed out) — so cold launch always lands somewhere real.
// ============================================================================

import { Redirect } from 'expo-router';

export default function NotFound() {
  return <Redirect href="/tabs" />;
}
