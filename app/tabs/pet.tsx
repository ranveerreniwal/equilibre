// ============================================================================
// app/tabs/pet.tsx — the interactive companion + XP closet + streak store.
// ----------------------------------------------------------------------------
// The pet's face mirrors the user's recent mood. A goal-completion celebration
// animates it (a quick bounce). The closet lets the user buy + equip accessories
// with XP via the server-authoritative purchase_item RPC — insufficient balance
// is blocked with a clear message. The streak-freeze token is sold here too.
// ============================================================================

import React, { useCallback, useRef, useState } from 'react';
import { ScrollView, View, Pressable, Animated, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, BackButton } from '../../lib/ui';
import { useFeedback } from '../../lib/useFeedback';
import { AnimatedPet, AnimatedPetHandle, PetAnim } from '../../lib/AnimatedPet';
import { ACCESSORIES, getPetMood, getInventory, purchase, PetMood } from '../../lib/pet';
import { useProfile } from '../../lib/useProfile';

const STREAK_FREEZE_COST = 300; // matches ORIGINAL.html (in Petals, not XP)

// Companion has no ORIGINAL.html idle-animation spec of its own (that screen
// isn't in ORIGINAL.html at all), so this extends the Study pet's XP-tier
// mapping to check-in mood along the same lazy/static/bob scale.
const MOOD_ANIM: Record<PetMood, PetAnim> = {
  low: 'lazy', neutral: 'none', content: 'none', happy: 'bob',
};

export default function Pet() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { profile, refresh } = useProfile();

  const [mood, setMood] = useState<PetMood>('neutral');
  const [inventory, setInventory] = useState<Record<string, number>>({});
  const [equipped, setEquipped] = useState<string[]>([]);
  const bounce = useRef(new Animated.Value(1)).current;
  const petRef = useRef<AnimatedPetHandle>(null);

  const load = useCallback(async () => {
    const [m, inv] = await Promise.all([getPetMood(), getInventory()]);
    setMood(m);
    setInventory(inv);
    // Auto-equip everything owned (simple model; toggling could come later).
    setEquipped(Object.keys(inv).filter((k) => k.startsWith('pet_') && inv[k] > 0));
    refresh();
  }, [refresh]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function celebrate() {
    Animated.sequence([
      Animated.timing(bounce, { toValue: 1.15, duration: 150, useNativeDriver: true }),
      Animated.spring(bounce, { toValue: 1, useNativeDriver: true }),
    ]).start();
  }

  async function buy(itemKey: string, cost: number, label: string) {
    try {
      await purchase(itemKey, cost);
      show(`${label} unlocked!`, 'success');
      celebrate();
      load();
    } catch (e: any) {
      if (e.message === 'INSUFFICIENT_PETALS') show('Not enough Petals yet', 'error');
      else show(e.message ?? 'Purchase failed', 'error');
    }
  }

  const moodLabel: Record<PetMood, string> = {
    happy: 'feeling great', content: 'doing okay', low: 'a little tender', neutral: 'waiting for you',
  };

  const owns = (k: string) => (inventory[k] ?? 0) > 0;
  const freezeCount = inventory['streak_freeze'] ?? 0;

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Your companion</Text>
      </View>

      <Pressable onPress={celebrate} style={{ alignItems: 'center', marginVertical: 12 }}>
        <Animated.View style={{ transform: [{ scale: bounce }] }}>
          <AnimatedPet ref={petRef} anim={MOOD_ANIM[mood]} mood={mood} accessories={equipped} size={170} />
        </Animated.View>
        <Text variant="muted" style={{ marginTop: 8 }}>Your buddy is {moodLabel[mood]}.</Text>
        <Text variant="muted" style={{ fontSize: 11 }}>(reflects your recent check-ins)</Text>
      </Pressable>
      {mood === 'happy' && (
        <Button
          title="Do a trick"
          variant="ghost"
          size="sm"
          onPress={() => petRef.current?.trick()}
          style={{ alignSelf: 'center', width: 160, marginBottom: 12 }}
        />
      )}

      {/* Petals balance — separate from XP, so spending here never touches your level */}
      <View style={[styles.card, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
        <Text variant="label">Your balance</Text>
        <Text style={{ color: palette.accent, fontWeight: '800', fontSize: 18 }}>🌸 {profile?.petals ?? 0}</Text>
      </View>

      {/* Closet */}
      <Text variant="label" style={{ marginTop: 12, marginBottom: 10 }}>XP Closet</Text>
      <View style={{ gap: 10 }}>
        {ACCESSORIES.map((a) => (
          <View key={a.key} style={[styles.row, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ fontSize: 26 }}>{a.glyph}</Text>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: palette.text, fontWeight: '700' }}>{a.label}</Text>
              <Text variant="muted" style={{ fontSize: 12 }}>🌸 {a.cost}</Text>
            </View>
            {owns(a.key) ? (
              <Text style={{ color: palette.good, fontWeight: '700' }}>Owned</Text>
            ) : (
              <Button title="Buy" onPress={() => buy(a.key, a.cost, a.label)} style={{ width: 90, paddingVertical: 10 }} />
            )}
          </View>
        ))}
      </View>

      {/* Streak-freeze store */}
      <Text variant="label" style={{ marginTop: 16, marginBottom: 10 }}>Streak protection</Text>
      <View style={[styles.row, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={{ fontSize: 26 }}>❄️</Text>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={{ color: palette.text, fontWeight: '700' }}>Streak-Freeze Token</Text>
          <Text variant="muted" style={{ fontSize: 12 }}>
            Owned: {freezeCount} · saves a missed day · 🌸 {STREAK_FREEZE_COST}
          </Text>
        </View>
        <Button title="Buy" onPress={() => buy('streak_freeze', STREAK_FREEZE_COST, 'Streak-freeze')} style={{ width: 90, paddingVertical: 10 }} />
      </View>

      <Button title="Back" variant="ghost" onPress={() => router.back()} style={{ marginTop: 16 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, padding: 14 },
});
