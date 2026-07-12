// ============================================================================
// app/tabs/quotes.tsx — searchable quote library + quote of the day.
// ----------------------------------------------------------------------------
// Instant offline search by quote text OR author, a category-filter pill row
// (ORIGINAL.html's renderQuoteList()/`.affirm`+`.mini` styling, ported from
// author-filtering to category-filtering since 185 quotes across ~150+
// distinct authors makes an author pill row unusable — 9 categories doesn't),
// and a per-quote "set as today's affirmation" button that writes into the
// shared MIND_KEY state Mind's affirmation card reads from. User-written
// affirmations are stored as their own local list (MY_AFFIRMATIONS_KEY),
// shown in their own section, never mixed into the built-in library.
// ============================================================================

import React, { useMemo, useState } from 'react';
import { ScrollView, View, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, BackButton, Mini } from '../../lib/ui';
import { colors, typography } from '../../lib/theme';
import { searchQuotes, quoteOfTheDay, QUOTE_CATEGORIES, Quote } from '../../lib/quotes';
import { useLocalState } from '../../lib/localStore';
import { MIND_KEY, DEFAULT_MIND, MY_AFFIRMATIONS_KEY, DEFAULT_MY_AFFIRMATIONS, MyAffirmation } from '../../lib/trackers';
import { useFeedback } from '../../lib/useFeedback';
import { useProfile } from '../../lib/useProfile';

export default function Quotes() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { profile } = useProfile();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [ownText, setOwnText] = useState('');
  const [, setMindState] = useLocalState(MIND_KEY, DEFAULT_MIND);
  const [myAffirmations, setMyAffirmations] = useLocalState<MyAffirmation[]>(MY_AFFIRMATIONS_KEY, DEFAULT_MY_AFFIRMATIONS);
  const results = useMemo(() => searchQuotes(q, category), [q, category]);
  const daily = useMemo(() => quoteOfTheDay(), []);

  function setAsAffirmation(text: string, author: string) {
    setMindState((prev) => ({ ...prev, todaysAffirmation: { text, author } }));
    show('Set as today\'s affirmation', 'success');
  }

  function saveOwnAffirmation() {
    const text = ownText.trim();
    if (!text) return show('Write something first.', 'error');
    const author = profile?.displayName || 'You';
    setMyAffirmations((prev) => [{ id: String(Date.now()), text, author, createdAt: Date.now() }, ...prev]);
    setMindState((prev) => ({ ...prev, todaysAffirmation: { text, author } }));
    setOwnText('');
    show('Set as today\'s affirmation', 'success');
  }

  function deleteMyAffirmation(id: string) {
    setMyAffirmations((prev) => prev.filter((a) => a.id !== id));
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
        <Text style={{ color: palette.accentInk, fontFamily: typography.serif, fontStyle: 'italic', fontSize: 18, lineHeight: 25 }}>
          "{daily.text}"
        </Text>
        <Text style={{ color: palette.accentInk, fontFamily: typography.mono, fontWeight: '700', marginTop: 10 }}>— {daily.author}</Text>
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

      {/* Your own saved affirmations — distinct from the built-in library below */}
      {myAffirmations.length > 0 && (
        <>
          <Text variant="label" style={{ marginTop: 4, marginBottom: 10 }}>Your affirmations</Text>
          {myAffirmations.map((a) => (
            <View key={a.id} style={[styles.card, { backgroundColor: palette.surfaceAlt, borderColor: palette.accent }]}>
              <Text style={{ color: palette.text, fontFamily: typography.serif, fontStyle: 'italic', fontSize: 15, lineHeight: 21 }}>
                "{a.text}"
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                <Mini style={{ color: colors.roseDeep, fontWeight: '700' }}>— {a.author}</Mini>
                <Pressable onPress={() => deleteMyAffirmation(a.id)} hitSlop={8}>
                  <Text style={{ color: colors.mauveSoft, fontSize: 18 }}>×</Text>
                </Pressable>
              </View>
              <Button title="Set as today's affirmation" variant="ghost" size="sm" onPress={() => setAsAffirmation(a.text, a.author)} style={{ marginTop: 10 }} />
            </View>
          ))}
        </>
      )}

      <Text variant="label" style={{ marginTop: 4, marginBottom: 10 }}>Quote library</Text>
      <Input placeholder="Search quotes or authors..." value={q} onChangeText={setQ} />

      {/* Category filter pills */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable
            onPress={() => setCategory(null)}
            style={{ paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999, backgroundColor: !category ? palette.accent : palette.surfaceAlt }}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: !category ? palette.accentInk : palette.text }}>All</Text>
          </Pressable>
          {QUOTE_CATEGORIES.map((c) => (
            <Pressable
              key={c}
              onPress={() => setCategory(category === c ? null : c)}
              style={{ paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999, backgroundColor: category === c ? palette.accent : palette.surfaceAlt }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: category === c ? palette.accentInk : palette.text }}>{c}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <Text variant="muted" style={{ fontSize: 12, marginVertical: 10 }}>
        {results.length} result{results.length === 1 ? '' : 's'}
      </Text>

      {results.map((quote: Quote) => (
        <View key={quote.id} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontFamily: typography.serif, fontStyle: 'italic', fontSize: 15, lineHeight: 21 }}>
            "{quote.text}"
          </Text>
          <Mini style={{ marginTop: 8, color: colors.roseDeep, fontWeight: '700' }}>— {quote.author}</Mini>
          <Button title="Set as today's affirmation" variant="ghost" size="sm" onPress={() => setAsAffirmation(quote.text, quote.author)} style={{ marginTop: 10 }} />
        </View>
      ))}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
});
