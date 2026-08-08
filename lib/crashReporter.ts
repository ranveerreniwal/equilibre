// ============================================================================
// lib/crashReporter.ts — scaffolding for a real crash reporter (Sentry).
// ----------------------------------------------------------------------------
// Every render crash (lib/ErrorBoundary.tsx) and every uncaught JS exception
// outside React's render tree (the global handler below) already funnels
// through captureException() — this is the one place a real SDK needs to
// plug in. Today it just logs, because there's no Sentry project/DSN yet
// (needs the user's own signup — can't be created autonomously) and wiring
// the real `@sentry/react-native` package means a new native dependency plus
// a full rebuild (npx expo run:ios), which CLAUDE.md's working rules ask to
// hold off on until there's something real to point it at.
//
// To go live once a DSN exists:
//   1. npm install @sentry/react-native && npx pod-install
//   2. Set EXPO_PUBLIC_SENTRY_DSN in .env.local
//   3. In initCrashReporter(), replace the early-return with
//      Sentry.init({ dsn: SENTRY_DSN, tracesSampleRate: ... })
//   4. In captureException(), replace the console.error with
//      Sentry.captureException(error, { extra: context })
//   5. npx expo run:ios (native rebuild)
// No other call site changes — ErrorBoundary and the global handler below
// already call these two functions.
// ============================================================================

const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;

export function initCrashReporter(): void {
  if (!SENTRY_DSN) return; // no project configured yet — see header comment
  console.warn('[crashReporter] EXPO_PUBLIC_SENTRY_DSN is set but @sentry/react-native is not wired in yet — see lib/crashReporter.ts');
}

export function captureException(error: unknown, context?: Record<string, unknown>): void {
  console.error('[crashReporter]', error, context ?? '');
}

// Catches uncaught JS exceptions that happen outside React's render tree
// (e.g. inside a setTimeout/event callback), which ErrorBoundary can't see —
// componentDidCatch only fires for errors thrown during render.
export function installGlobalErrorHandler(): void {
  const prevHandler = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    captureException(error, { isFatal, source: 'globalHandler' });
    prevHandler(error, isFatal);
  });
}
