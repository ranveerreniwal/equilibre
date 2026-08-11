// ============================================================================
// entry.js — native entry point (iOS/Android). UNCHANGED behavior.
// ----------------------------------------------------------------------------
// package.json's "main" points here instead of directly at
// "expo-router/entry" so that web can get its own entry file (entry.web.js,
// picked automatically by Metro's platform-extension resolution) without
// touching native at all. This file just delegates straight through to
// expo-router's own entry unmodified — same import, same renderRootComponent
// call, zero behavior change for iOS/Android.
//
// See entry.web.js for why web needs a different file.
// ============================================================================
import 'expo-router/entry';
