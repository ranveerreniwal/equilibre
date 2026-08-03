// ============================================================================
// babel.config.js — no file existed here before (Metro was applying
// babel-preset-expo's defaults implicitly). Made explicit now because
// react-native-reanimated's worklet transform requires a real babel plugin
// entry — there's no way to configure that without this file existing.
// The reanimated plugin must be listed last (its own requirement).
// ============================================================================

module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: ['react-native-reanimated/plugin'],
    // L-02 (security audit): console.* calls were shipping into production
    // builds (native release builds and the Vercel web export) as-is,
    // visible to anyone with device-log or browser-console access. Scoped
    // to the `production` env only — `npx expo start`/dev builds keep every
    // console.* call for normal debugging.
    env: {
      production: {
        plugins: ['transform-remove-console'],
      },
    },
  };
};
