// eslint-disable-next-line @typescript-eslint/no-var-requires
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// react-native-maps has no web renderer. app/tobacco-location-picker.web.tsx
// already covers the real route for web navigation, but expo-router's
// generated route-context module statically requires every platform variant
// of a route (including the native-only .tsx one) to build its route table,
// so react-native-maps still gets pulled into the web bundle graph even
// though it's dead code there. Its Fabric native components import
// react-native internals with no web build (react-native/Libraries/...
// Platform has no plain/.web fallback), which fails Metro resolution outright.
// Stubbing the package to empty for web sidesteps that; the file that
// imports it is never rendered on web anyway.
const origResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform, ...rest) => {
  if (platform === 'web' && moduleName === 'react-native-maps') {
    return { type: 'empty' };
  }
  if (origResolveRequest) return origResolveRequest(context, moduleName, platform, ...rest);
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
