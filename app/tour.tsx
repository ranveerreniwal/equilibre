// ============================================================================
// app/tour.tsx — "How Équilibre works", reachable from Settings any time.
// Same content as onboarding's step-1 feature tour (lib/featureTour.ts) so a
// user who skimmed past it at signup — or just wants a refresher — has a
// real place to find it again, per the app's own onboarding copy promising
// exactly that ("find this again any time from Settings").
// ============================================================================

import React from 'react';
import { ScrollView, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, BackButton } from '../lib/ui';
import { Icon } from '../lib/icons';
import { TOUR_FEATURES } from '../lib/featureTour';
import { ScreenEnter } from '../lib/ScreenEnter';

export default function Tour() {
  const { palette } = useTheme();
  const router = useRouter();

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
          <BackButton onPress={() => router.back()} />
          <Text variant="title">How Équilibre works</Text>
        </View>
        <Text variant="muted" style={{ marginBottom: 16 }}>A quick look at where everything lives.</Text>

        <View style={{ gap: 12 }}>
          {TOUR_FEATURES.map((f) => (
            <View
              key={f.key}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 14,
                backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.border,
                borderRadius: 16, padding: 16,
              }}
            >
              <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={f.icon} size={19} color={palette.accentInk} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: palette.text }}>{f.title}</Text>
                <Text style={{ fontSize: 12.5, color: palette.textMuted, marginTop: 2 }}>{f.desc}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
