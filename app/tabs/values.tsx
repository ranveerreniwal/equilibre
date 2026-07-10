// ============================================================================
// app/tabs/values.tsx — the "My Values & Why" identity screen.
// ----------------------------------------------------------------------------
// A single, editable statement of what matters to the user and why. Written
// once, revisited anytime. The app resurfaces this automatically when a streak
// breaks (see the streak logic / pet screen), turning a setback into a reminder
// of purpose rather than a punishment.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { ScrollView, View, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input } from '../../lib/ui';
import { useFeedback } from '../../lib/useFeedback';
import { saveValues, getValues, XP } from '../../lib/actions';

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
    show('Saved', 'success');
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <Text variant="title" style={{ marginBottom: 6 }}>My Values & Why</Text>
      <Text variant="muted" style={{ marginBottom: 16 }}>
        What matters to you, and why? We'll gently bring this back when things get hard.
      </Text>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Input
          placeholder="I want to feel calmer and more present because..."
          value={body}
          onChangeText={setBody}
          multiline
          style={{ height: 160, textAlignVertical: 'top' }}
          editable={loaded}
        />
      </View>

      <Button title="Save" onPress={submit} loading={busy} />
      <Button title="Back" variant="ghost" onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
});
