// ============================================================================
// app/tabs/_layout.tsx — the main bottom tab navigator.
// ----------------------------------------------------------------------------
// Five tabs, matching ORIGINAL.html's #s-home/#s-mind/#s-study/#s-peer/#s-profile
// exactly: Home, Mind, Study, Community, You. White bar, 1px top border,
// active = rose, inactive = mauve-soft — regardless of the app's own
// light/dark toggle, since the tab bar itself stays on-brand in both (the
// palette's surface/border/accent/textMuted already resolve to sane values
// in dark mode too).
//
// Journal, Pet, and Family are NOT tabs — they're reachable from the You
// (profile) screen, per CLAUDE.md. Every other action screen is registered
// with href:null so it's routable via router.push but never shows a tab
// button.
// ============================================================================

import React from 'react';
import { Tabs } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Icon, IconName } from '../../lib/icons';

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
        tabBarLabelStyle: { fontSize: 9.5, fontWeight: '700' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: TabIcon('home') }} />
      <Tabs.Screen name="mind" options={{ title: 'Mind', tabBarIcon: TabIcon('mind') }} />
      <Tabs.Screen name="study" options={{ title: 'Study', tabBarIcon: TabIcon('study') }} />
      <Tabs.Screen name="community" options={{ title: 'Community', tabBarIcon: TabIcon('community') }} />
      <Tabs.Screen name="profile" options={{ title: 'You', tabBarIcon: TabIcon('you') }} />

      {/* Focus-area + support screens: reachable via router.push from Home/You,
          not tab bar items. */}
      <Tabs.Screen name="tobacco" options={{ href: null }} />
      <Tabs.Screen name="alcohol" options={{ href: null }} />
      <Tabs.Screen name="screen" options={{ href: null }} />
      <Tabs.Screen name="report" options={{ href: null }} />
      <Tabs.Screen name="support" options={{ href: null }} />
      <Tabs.Screen name="premium" options={{ href: null }} />
      <Tabs.Screen name="parental" options={{ href: null }} />

      {/* Reachable from the You screen. */}
      <Tabs.Screen name="journal" options={{ href: null }} />
      <Tabs.Screen name="pet" options={{ href: null }} />
      <Tabs.Screen name="family" options={{ href: null }} />
      <Tabs.Screen name="badges" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />

      {/* Legacy standalone tool screens, folded into Mind now but kept
          routable in case anything still links to them directly. */}
      <Tabs.Screen name="checkin" options={{ href: null }} />
      <Tabs.Screen name="mood" options={{ href: null }} />
      <Tabs.Screen name="breathing" options={{ href: null }} />
      <Tabs.Screen name="wins" options={{ href: null }} />
      <Tabs.Screen name="values" options={{ href: null }} />
      <Tabs.Screen name="letter" options={{ href: null }} />
      <Tabs.Screen name="quotes" options={{ href: null }} />
      <Tabs.Screen name="audio" options={{ href: null }} />
    </Tabs>
  );
}
