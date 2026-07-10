// ============================================================================
// app/tabs/quotes.tsx — searchable quote library + quote of the day.
// ----------------------------------------------------------------------------
// Instant offline search by quote text OR author. A daily featured quote sits
// at the top. Purely calming reference content — no XP, no pressure.
// ============================================================================

import React, { useMemo, useState } from 'react';
import { ScrollView, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input } from '../../lib/ui';
import { searchQuotes, quoteOfTheDay } from '../../lib/quotes';

export default function Quotes() {
  const { palette } = useTheme();
  const router = useRouter();
  const [q, setQ] = useState('');
  const results = useMemo(() => searchQuotes(q), [q]);
  const daily = useMemo(() => quoteOfTheDay(), []);

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Text variant="title" style={{ marginBottom: 6 }}>Wisdom</Text>
      <Text variant="muted" style={{ marginBottom: 16 }}>Search by words or by who said them.</Text>

      {/* Quote of the day */}
      <View style={[styles.card, { backgroundColor: palette.accent }]}>
        <Text style={{ color: palette.accentInk, fontSize: 16, fontStyle: 'italic', lineHeight: 24 }}>
          "{daily.text}"
        </Text>
        <Text style={{ color: palette.accentInk, fontWeight: '700', marginTop: 10 }}>— {daily.author}</Text>
      </View>

      <Input placeholder="Search quotes or authors..." value={q} onChangeText={setQ} />

      <Text variant="muted" style={{ fontSize: 12, marginVertical: 10 }}>
        {results.length} result{results.length === 1 ? '' : 's'}
      </Text>

      {results.map((quote, i) => (
        <View key={i} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontStyle: 'italic', lineHeight: 22 }}>"{quote.text}"</Text>
          <Text variant="muted" style={{ marginTop: 8, fontWeight: '600' }}>— {quote.author}</Text>
        </View>
      ))}

      <Button title="Back" variant="ghost" onPress={() => router.back()} style={{ marginTop: 8 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
});
