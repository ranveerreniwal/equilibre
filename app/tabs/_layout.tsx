// ============================================================================
// app/tabs/_layout.tsx — the main bottom tab navigator.
// ----------------------------------------------------------------------------
// Five tabs, matching ORIGINAL.html's #s-home/#s-mind/#s-study/#s-peer/
// #s-profile exactly: Home, Mind, Study, Community, You. White bar, 1px top
// border, active = rose, inactive = mauve-soft — regardless of the app's own
// light/dark toggle, since the tab bar itself stays on-brand in both (the
// palette's surface/border/accent/textMuted already resolve to sane values
// in dark mode too).
//
// Journal, Pets, and Family are NOT tabs — they're reachable from the You
// (profile) screen, per CLAUDE.md. (Pets briefly had its own tab when the
// old single-companion Study pet was replaced with a real collect/hatch/
// trade game — reverted per an explicit code-review pass: CLAUDE.md's
// five-tab rule is not a suggestion, and "don't add or rename features on
// your own" covers adding a tab just as much as adding a screen.) Every
// screen like this lives as a sibling file directly under app/ (not
// app/tabs/) so it gets real push/back history from the root Stack, instead
// of being a flat, hidden Tabs.Screen — a flat tabs navigator treats
// router.push to another Tabs.Screen as a tab switch, not a stack push, so
// router.back() from one had nowhere real to return to and fell back to
// this navigator's initial tab (Home) regardless of which screen actually
// pushed it.
// ============================================================================

import React from 'react';
import { Tabs } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Icon, IconName } from '../../lib/icons';
import { typography } from '../../lib/theme';

function TabIcon(name: IconName) {
  return ({ color }: { color: string }) => <Icon name={name} size={24} color={color} strokeWidth={1.8} />;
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
      <Tabs.Screen name="community" options={{ title: 'Community', tabBarIcon: TabIcon('community') }} />
      <Tabs.Screen name="profile" options={{ title: 'You', tabBarIcon: TabIcon('you') }} />
    </Tabs>
  );
}
