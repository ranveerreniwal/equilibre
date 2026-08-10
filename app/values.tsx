// ============================================================================
// app/values.tsx — the "My Values & Why" identity screen.
// ----------------------------------------------------------------------------
// A single, editable statement of what matters to the user and why. Written
// once, revisited anytime. The app resurfaces this automatically when a streak
// breaks (see the streak logic / pet screen), turning a setback into a reminder
// of purpose rather than a punishment.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { ScrollView, View, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Button, Input, BackButton } from '../lib/ui';
import { useFeedback } from '../lib/useFeedback';
import { saveValues, getValues, XP } from '../lib/actions';
import { ScreenEnter } from '../lib/ScreenEnter';

export default function Values() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const [body, setBody] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    getValues().then((v) => { setBody(v); setLoaded(true); });
  }, []));

  async function submit() {
    if (!body.trim()) return show('Write a few words first.', 'error');
    setBusy(true);
    const res = await saveValues(body.trim());
    setBusy(false);
    if (!res.ok) return show(res.error, 'error');
    show(res.data.xpAwarded ? `Saved — +${XP.values} XP` : 'Saved', 'success');
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap} keyboardDismissMode="on-drag">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">My Values & Why</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>
        What matters to you, and why? We'll gently bring this back when things get hard.
      </Text>

      <Card>
        <Input
          placeholder="I want to feel calmer and more present because..."
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={2000}
          style={{ height: 160, textAlignVertical: 'top' }}
          editable={loaded}
        />
      </Card>

      <Button title="Save" onPress={submit} loading={busy} disabled={!body.trim()} />
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
