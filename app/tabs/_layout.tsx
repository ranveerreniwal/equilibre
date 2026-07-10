// ============================================================================
// app/tabs/_layout.tsx — the main bottom tab navigator.
// ----------------------------------------------------------------------------
// Five primary destinations. The tab bar is themed (dark mode + hot-pink active
// tint). The "Family" tab shows for everyone but renders different content
// depending on account type (parent dashboard vs. child's guardian view) —
// that branching lives inside the screen, not here.
//
// Icons use simple emoji glyphs for now to avoid an icon-font dependency; these
// can be swapped for vector icons later without touching layout.
// ============================================================================

import React from 'react';
import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useTheme } from '../../lib/ThemeProvider';

function TabGlyph({ glyph, color }: { glyph: string; color: string }) {
  return <Text style={{ fontSize: 22, color }}>{glyph}</Text>;
}

type IconProps = { color: string };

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
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }: IconProps) => <TabGlyph glyph="🏠" color={color} />,
        }}
      />
      <Tabs.Screen
        name="journal"
        options={{
          title: 'Journal',
          tabBarIcon: ({ color }: IconProps) => <TabGlyph glyph="📔" color={color} />,
        }}
      />
      <Tabs.Screen
        name="pet"
        options={{
          title: 'Pet',
          tabBarIcon: ({ color }: IconProps) => <TabGlyph glyph="🐾" color={color} />,
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: 'Community',
          tabBarIcon: ({ color }: IconProps) => <TabGlyph glyph="👥" color={color} />,
        }}
      />
      <Tabs.Screen
        name="family"
        options={{
          title: 'Family',
          tabBarIcon: ({ color }: IconProps) => <TabGlyph glyph="👨‍👩‍👧" color={color} />,
        }}
      />

      {/* Action screens live under /tabs for routing but are NOT tab bar items.
          href:null keeps them navigable via router.push while hiding the button. */}
      <Tabs.Screen name="checkin"   options={{ href: null }} />
      <Tabs.Screen name="mood"      options={{ href: null }} />
      <Tabs.Screen name="breathing" options={{ href: null }} />
      <Tabs.Screen name="wins"      options={{ href: null }} />
      <Tabs.Screen name="values"    options={{ href: null }} />
      <Tabs.Screen name="letter"    options={{ href: null }} />
      <Tabs.Screen name="badges"    options={{ href: null }} />
      <Tabs.Screen name="quotes"    options={{ href: null }} />
      <Tabs.Screen name="audio"     options={{ href: null }} />
      <Tabs.Screen name="settings"  options={{ href: null }} />
    </Tabs>
  );
}
