// ============================================================================
// app/tobacco-location-picker.web.tsx — web build of the trigger-location
// picker route.
// ----------------------------------------------------------------------------
// react-native-maps has no working web renderer (MapView resolves to a blank
// placeholder there, and Marker has no web variant at all — its native-only
// submodules pull in react-native internals that don't resolve for web at
// bundle time, not just at runtime). Metro picks this .web.tsx file over the
// real map picker for web builds, so react-native-maps is never even
// imported here — a runtime Platform.OS check in the same file as the
// import isn't enough, since Metro must resolve every top-level import
// regardless of which branch runs.
// app/tobacco.tsx already skips offering this route on web (routes straight
// to "Type a name" instead), so this covers anyone who reaches it directly
// (a bookmark, a shared link, back-forward cache).
// ============================================================================

import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, BackButton } from '../lib/ui';
import { Icon } from '../lib/icons';
import { typography } from '../lib/theme';
import { ScreenEnter } from '../lib/ScreenEnter';

export default function TobaccoLocationPickerWeb() {
  const { palette } = useTheme();
  const router = useRouter();

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
      <View style={{ position: 'absolute', top: 60, left: 20 }}>
        <BackButton onPress={() => router.back()} />
      </View>
      <Icon name="pin" size={32} color={palette.textMuted} />
      <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 18, color: palette.text, marginTop: 14, textAlign: 'center' }}>
        Map picker isn't available on web
      </Text>
      <Text variant="muted" style={{ textAlign: 'center', marginTop: 8, maxWidth: 280 }}>
        Go back and use "Type a name" to add a trigger location instead — the map picker needs the iOS app.
      </Text>
    </ScreenEnter>
  );
}
