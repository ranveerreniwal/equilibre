// ============================================================================
// entry.web.js — web-only entry point. Metro picks this over entry.js
// automatically for web bundles (platform-extension resolution), so iOS/
// Android are completely unaffected by anything in this file.
// ----------------------------------------------------------------------------
// THE BUG THIS FIXES: getequilibre.com routes (e.g. /about, /journal,
// /distortion-catcher) showed a blank white screen for 5-9s on cold loads
// before real content or the /auth redirect appeared.
//
// app.json sets web.output to "server", so `expo export` genuinely
// server-renders each route's real HTML up front — including app/_layout.tsx's
// branded loading overlay (Logo + spinner) for the session-check window. That
// part already works: curling any of the affected routes shows the overlay
// fully present in the raw HTML. The overlay is not the problem.
//
// The problem is what the CLIENT does once its JS bundle (~6MB, ~1.7MB
// brotli'd) finishes loading. expo-router's default web entry
// (expo-router/entry -> expo's registerRootComponent, in node_modules) only
// hydrates that server markup if process.env.EXPO_PUBLIC_USE_STATIC === '1'.
// @expo/cli's metro config *does* set that env var to '1' for web.output
// "server"/"static" — confirmed via debug instrumentation of
// withMetroMultiPlatform.js, and it's set process-globally before any
// bundling starts. But the babel plugin that inlines EXPO_PUBLIC_* vars into
// the bundle (babel-preset-expo's expo-router-plugin) never touches
// node_modules files, and registerRootComponent.js lives in
// node_modules/expo/build/launch. So the check never gets inlined to `true`
// — it hard-bakes to `hydrate: false` in every web build, verified directly
// in both a from-scratch local `expo export` and the live production bundle
// (grep the shipped entry-*.js for "hydrate:" — it's the literal `!1`).
//
// With hydrate: false, react-native-web calls ReactDOM.createRoot(root)
// .render(...) instead of hydrateRoot(...) (see
// react-native-web/dist/exports/AppRegistry/renderApplication.js). createRoot
// on a non-empty container discards the existing DOM and rebuilds from
// scratch rather than attaching to it — throwing away the server-rendered
// overlay/content the instant the client bundle finishes executing, and
// redoing all of it (including reloading fonts and re-running the Supabase
// session check from zero) instead of picking up where the server left off.
// On a slow connection, that's exactly the multi-second gap users saw.
//
// Fix: mount with hydrate: true explicitly, bypassing the broken env-var
// check entirely rather than trying to coax Expo's internal plumbing into
// setting it (env vars, metro --clear, and a from-scratch worktree with no
// cache all failed to change the baked-in value — this is a real upstream
// gap in how expo-router-plugin.js scopes node_modules, not a caching or
// config issue on our end).
// ============================================================================
import '@expo/metro-runtime';
import { App } from 'expo-router/build/qualified-entry';
import { AppRegistry } from 'react-native';

// Mirrors expo-router/build/renderRootComponent.js's dev-mode wrapping so we
// don't lose the Fast Refresh error overlay in local dev.
const Root = __DEV__ ? require('@expo/metro-runtime/error-overlay').withErrorOverlay(App) : App;

AppRegistry.registerComponent('main', () => Root);

if (typeof window !== 'undefined') {
  const rootTag = document.getElementById('root');
  AppRegistry.runApplication('main', { rootTag, hydrate: true });
}
