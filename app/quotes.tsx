// ============================================================================
// app/quotes.tsx — searchable quote library + quote of the day.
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

import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, ScrollView, View, StyleSheet, Pressable, Animated } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Button, Input, BackButton, Mini, usePressScale } from '../lib/ui';
import { typography } from '../lib/theme';
import { searchQuotes, quoteOfTheDay, QUOTE_CATEGORIES } from '../lib/quotes';
import { useLocalState } from '../lib/localStore';
import { MIND_KEY, DEFAULT_MIND, MY_AFFIRMATIONS_KEY, DEFAULT_MY_AFFIRMATIONS, MyAffirmation } from '../lib/trackers';
import { useFeedback } from '../lib/useFeedback';
import { useProfile } from '../lib/useProfile';
import { listRecentMoods } from '../lib/actions';
import { moodAverageFromEntries } from '../lib/adaptiveDifficulty';
import { ScreenEnter } from '../lib/ScreenEnter';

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
  // Personalizes the daily quote to focus areas / recent mood (lib/quotes.ts)
  // instead of picking uniformly at random from all 185.
  const [moodAvg, setMoodAvg] = useState<number | null>(null);
  useEffect(() => {
    listRecentMoods(7).then((res) => setMoodAvg(res.ok ? moodAverageFromEntries(res.data) : null));
  }, []);
  const daily = useMemo(
    () => quoteOfTheDay({ focusAreas: profile?.focusAreas ?? undefined, moodAvg }),
    [profile?.focusAreas, moodAvg],
  );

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

  const allPillScale = usePressScale();

  const listHeader = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Wisdom</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>Search by words or by who said them.</Text>

      {/* Quote of the day */}
      <Card style={{ backgroundColor: palette.accent, borderWidth: 0 }}>
        <Text style={{ color: palette.accentInk, fontFamily: typography.serif, fontStyle: 'italic', fontSize: 18, lineHeight: 25 }}>
          "{daily.text}"
        </Text>
        <Text style={{ color: palette.accentInk, fontFamily: typography.mono, fontWeight: '700', marginTop: 10 }}>— {daily.author}</Text>
      </Card>

      {/* Write your own affirmation */}
      <Card>
        <Text variant="label" style={{ marginBottom: 8 }}>Write your own affirmation</Text>
        <Input
          placeholder="Something true you need to hear today..."
          value={ownText}
          onChangeText={setOwnText}
          multiline
          style={{ height: 60, textAlignVertical: 'top' }}
        />
        <Button title="Set as today's affirmation" size="sm" onPress={saveOwnAffirmation} style={{ marginTop: 10 }} />
      </Card>

      {/* Your own saved affirmations — distinct from the built-in library below */}
      {myAffirmations.length > 0 && (
        <>
          <Text variant="label" style={{ marginTop: 4, marginBottom: 10 }}>Your affirmations</Text>
          {myAffirmations.map((a) => (
            <Card key={a.id} variant="tint" style={{ borderColor: palette.accent }}>
              <Text style={{ color: palette.text, fontFamily: typography.serif, fontStyle: 'italic', fontSize: 15, lineHeight: 21 }}>
                "{a.text}"
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                <Mini style={{ color: palette.accent, fontWeight: '700' }}>— {a.author}</Mini>
                <DeleteAffirmationButton onPress={() => deleteMyAffirmation(a.id)} />
              </View>
              <Button title="Set as today's affirmation" variant="ghost" size="sm" onPress={() => setAsAffirmation(a.text, a.author)} style={{ marginTop: 10 }} />
            </Card>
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
            onPressIn={allPillScale.onPressIn}
            onPressOut={allPillScale.onPressOut}
          >
            <Animated.View
              style={{
                paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999,
                backgroundColor: !category ? palette.accent : palette.surfaceAlt,
                transform: [{ scale: allPillScale.scale }],
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: !category ? palette.accentInk : palette.text }}>All</Text>
            </Animated.View>
          </Pressable>
          {QUOTE_CATEGORIES.map((c) => (
            <CategoryPill key={c} label={c} active={category === c} onPress={() => setCategory(category === c ? null : c)} />
          ))}
        </View>
      </ScrollView>

      <Text variant="muted" style={{ fontSize: 12, marginVertical: 10 }}>
        {results.length} result{results.length === 1 ? '' : 's'}
      </Text>
    </>
  );

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute', which needs the actual screen
          as its positioning context — it used to live inside listHeader,
          which scrolls away with the FlatList's content. This list runs to
          185 results, and "Set as today's affirmation" is on every single
          card, so a toast fired from a quote scrolled deep into the list
          rendered off-screen up near the header every time. Rendered as a
          sibling of the FlatList here instead, it stays fixed to the real
          viewport regardless of scroll position. */}
      <Feedback />
      <FlatList
        style={{ backgroundColor: palette.bg }}
        contentContainerStyle={styles.wrap}
        data={results}
        keyExtractor={(quote) => quote.id}
        ListHeaderComponent={listHeader}
        renderItem={({ item: quote }) => (
          <Card>
            <Text style={{ color: palette.text, fontFamily: typography.serif, fontStyle: 'italic', fontSize: 15, lineHeight: 21 }}>
              "{quote.text}"
            </Text>
            <Mini style={{ marginTop: 8, color: palette.accent, fontWeight: '700' }}>— {quote.author}</Mini>
            <Button title="Set as today's affirmation" variant="ghost" size="sm" onPress={() => setAsAffirmation(quote.text, quote.author)} style={{ marginTop: 10 }} />
          </Card>
        )}
      />
    </ScreenEnter>
  );
}

// DeleteAffirmationButton / CategoryPill — extracted out of their respective
// .map() calls above so each gets its own usePressScale() instance (a
// single shared scale value would animate every row/pill together on any
// one tap).
function DeleteAffirmationButton({ onPress }: { onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete affirmation">
      <Animated.View style={{ transform: [{ scale }] }}>
        <Text style={{ color: palette.textMuted, fontSize: 18 }}>×</Text>
      </Animated.View>
    </Pressable>
  );
}

function CategoryPill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut}>
      <Animated.View
        style={{
          paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999,
          backgroundColor: active ? palette.accent : palette.surfaceAlt,
          transform: [{ scale }],
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? palette.accentInk : palette.text }}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
