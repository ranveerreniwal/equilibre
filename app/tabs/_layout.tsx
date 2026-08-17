// ============================================================================
// app/tabs/_layout.tsx — the main bottom tab navigator.
// ----------------------------------------------------------------------------
// Six tabs. The first five match ORIGINAL.html's #s-home/#s-mind/#s-study/
// #s-peer/#s-profile exactly: Home, Mind, Study, Community, You. Pets is a
// deliberate addition on top of the original design spec — the old
// single-companion Study pet was retired in favor of a real collect/hatch/
// trade game (see lib/petSystem/petStore.ts), and it's stayed its own tab on
// an explicit, direct user call after a brief attempt at moving it under
// You per CLAUDE.md's original five-tab wording. If this gets revisited
// again, ask before moving it rather than re-deriving the CLAUDE.md rule in
// isolation — the six-tab layout is the current, confirmed intent. White
// bar, 1px top border, active = rose, inactive = mauve-soft — regardless of
// the app's own light/dark toggle, since the tab bar itself stays on-brand
// in both (the palette's surface/border/accent/textMuted already resolve to
// sane values in dark mode too).
//
// Journal and Family are NOT tabs — they're reachable from the You (profile)
// screen, per CLAUDE.md. Every other action/detail screen lives as a sibling
// file directly under app/ (not app/tabs/) so it gets real push/back history
// from the root Stack, instead of being a flat, hidden Tabs.Screen — a flat
// tabs navigator treats router.push to another Tabs.Screen as a tab switch,
// not a stack push, so router.back() from one had nowhere real to return to
// and fell back to this navigator's initial tab (Home) regardless of which
// screen actually pushed it.
// ============================================================================

import React from 'react';
import { ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Icon, IconName } from '../../lib/icons';
import { typography } from '../../lib/theme';

function TabIcon(name: IconName) {
  // React Navigation's tabBarIcon now types `color` as ColorValue (which
  // includes platform-specific OpaqueColorValue), but Icon's underlying
  // react-native-svg color prop only accepts string — the tab bar always
  // passes a plain hex string from our own palette, never an opaque one.
  return ({ color }: { color: ColorValue }) => <Icon name={name} size={24} color={color as string} strokeWidth={1.8} />;
}

export default function TabsLayout() {
  const { palette } = useTheme();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
          borderTopWidth: 1,
        },
        tabBarLabelStyle: { fontSize: 9.5, fontWeight: '700', fontFamily: typography.sansBold },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: TabIcon('home') }} />
      <Tabs.Screen name="mind" options={{ title: 'Mind', tabBarIcon: TabIcon('mind') }} />
      <Tabs.Screen name="study" options={{ title: 'Study', tabBarIcon: TabIcon('study') }} />
      <Tabs.Screen name="pets" options={{ title: 'Pets', tabBarIcon: TabIcon('paw') }} />
      <Tabs.Screen name="community" options={{ title: 'Community', tabBarIcon: TabIcon('community') }} />
      <Tabs.Screen name="profile" options={{ title: 'You', tabBarIcon: TabIcon('you') }} />
    </Tabs>
  );
}
