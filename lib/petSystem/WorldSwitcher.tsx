// ============================================================================
// lib/petSystem/WorldSwitcher.tsx — horizontal world picker for the Pets tab.
// ----------------------------------------------------------------------------
// Renders nothing while only one world exists (today: just 'meadow') — this
// is intentional, not a loading state. It means shipping this component is
// a complete no-op for every current user; the chrome only appears the
// moment a second world's row lands in pet_worlds (a later migration), with
// no further app.tsx changes required. Uses the existing Pill component's
// `active`/`locked` states as-is — no new UI primitive needed.
// ============================================================================

import React from 'react';
import { ScrollView } from 'react-native';
import { Pill } from '../ui';
import { PetWorld } from './worldStore';

export function WorldSwitcher({
  worlds,
  unlockedKeys,
  selected,
  onSelect,
  onPressLocked,
}: {
  worlds: PetWorld[];
  unlockedKeys: string[];
  selected: string;
  onSelect: (worldKey: string) => void;
  onPressLocked: (world: PetWorld) => void;
}) {
  if (worlds.length <= 1) return null;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
      {worlds.map((w) => {
        const isUnlocked = w.unlock_kind === 'free' || unlockedKeys.includes(w.key);
        return (
          <Pill
            key={w.key}
            label={w.name}
            active={selected === w.key}
            locked={!isUnlocked}
            onPress={() => (isUnlocked ? onSelect(w.key) : onPressLocked(w))}
          />
        );
      })}
    </ScrollView>
  );
}
