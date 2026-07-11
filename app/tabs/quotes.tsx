// ============================================================================
// app/tabs/quotes.tsx — searchable quote library + quote of the day.
// ----------------------------------------------------------------------------
// Instant offline search by quote text OR author, an author-filter pill row
// (ORIGINAL.html), and a per-quote "set as today's affirmation" button that
// writes into the shared MIND_KEY state Mind's affirmation card reads from.
// ============================================================================

import React, { useMemo, useState } from 'react';
import { ScrollView, View, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, BackButton } from '../../lib/ui';
import { searchQuotes, quoteOfTheDay, quoteAuthors, Quote } from '../../lib/quotes';
import { useLocalState } from '../../lib/localStore';
import { MIND_KEY, DEFAULT_MIND } from '../../lib/trackers';
import { useFeedback } from '../../lib/useFeedback';
import { useProfile } from '../../lib/useProfile';

export default function Quotes() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { profile } = useProfile();
  const [q, setQ] = useState('');
  const [author, setAuthor] = useState<string | null>(null);
  const [ownText, setOwnText] = useState('');
  const [, setMindState] = useLocalState(MIND_KEY, DEFAULT_MIND);
  const results = useMemo(() => searchQuotes(q, author), [q, author]);
  const daily = useMemo(() => quoteOfTheDay(), []);
  const authors = useMemo(() => quoteAuthors(), []);

  function setAsAffirmation(quote: Quote) {
    setMindState((prev) => ({ ...prev, todaysAffirmation: { text: quote.text, author: quote.author } }));
    show('Set as today\'s affirmation', 'success');
  }

  function saveOwnAffirmation() {
    const text = ownText.trim();
    if (!text) return show('Write something first.', 'error');
    setMindState((prev) => ({ ...prev, todaysAffirmation: { text, author: profile?.displayName || 'You' } }));
    setOwnText('');
    show('Set as today\'s affirmation', 'success');
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Wisdom</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>Search by words or by who said them.</Text>

      {/* Quote of the day */}
      <View style={[styles.card, { backgroundColor: palette.accent }]}>
        <Text style={{ color: palette.accentInk, fontSize: 16, fontStyle: 'italic', lineHeight: 24 }}>
          "{daily.text}"
        </Text>
        <Text style={{ color: palette.accentInk, fontWeight: '700', marginTop: 10 }}>— {daily.author}</Text>
      </View>

      {/* Write your own affirmation */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text variant="label" style={{ marginBottom: 8 }}>Write your own affirmation</Text>
        <Input
          placeholder="Something true you need to hear today..."
          value={ownText}
          onChangeText={setOwnText}
          multiline
          style={{ height: 60, textAlignVertical: 'top' }}
        />
        <Button title="Set as today's affirmation" size="sm" onPress={saveOwnAffirmation} style={{ marginTop: 10 }} />
      </View>

      <Input placeholder="Search quotes or authors..." value={q} onChangeText={setQ} />

      {/* Author filter pills */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable
            onPress={() => setAuthor(null)}
            style={{ paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999, backgroundColor: !author ? palette.accent : palette.surfaceAlt }}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: !author ? palette.accentInk : palette.text }}>All</Text>
          </Pressable>
          {authors.map((a) => (
            <Pressable
              key={a}
              onPress={() => setAuthor(author === a ? null : a)}
              style={{ paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999, backgroundColor: author === a ? palette.accent : palette.surfaceAlt }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: author === a ? palette.accentInk : palette.text }}>{a}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <Text variant="muted" style={{ fontSize: 12, marginVertical: 10 }}>
        {results.length} result{results.length === 1 ? '' : 's'}
      </Text>

      {results.map((quote, i) => (
        <View key={i} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontStyle: 'italic', lineHeight: 22 }}>"{quote.text}"</Text>
          <Text variant="muted" style={{ marginTop: 8, fontWeight: '600' }}>— {quote.author}</Text>
          <Button title="Set as today's affirmation" variant="ghost" size="sm" onPress={() => setAsAffirmation(quote)} style={{ marginTop: 10 }} />
        </View>
      ))}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
});
