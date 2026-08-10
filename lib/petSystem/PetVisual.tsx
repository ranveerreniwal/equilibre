// ============================================================================
// lib/petSystem/PetVisual.tsx — plays a pre-rendered animation clip
// (lib/petSystem/clips.ts) for a species+state if one is configured, else
// falls back to the existing hand-built 2D SVG component (lib/petSystem/
// registry.ts) unchanged. NOT wired into app/tabs/pets.tsx or app/tabs/
// study.tsx yet — those still call PET_REGISTRY directly, since there are
// no real clips to switch to and swapping already-working, tested rendering
// (including the ref-based trick system, which a fixed video loop can't
// replicate) for zero visible benefit isn't worth the risk. Once real clips
// exist, replace those direct PET_REGISTRY[...] calls with this component.
// ============================================================================

import React from 'react';
import { Video, ResizeMode } from 'expo-av';
import { PET_REGISTRY, SpeciesId } from './registry';
import { PetMood } from './moodEngine';
import { getClipUri, ClipState } from './clips';

export function PetVisual({
  species, mood, size, clipState = 'idle', sad,
}: {
  species: SpeciesId;
  mood: PetMood;
  size: number;
  clipState?: ClipState;
  sad?: boolean;
}) {
  const clipUri = getClipUri(species, clipState);
  if (clipUri) {
    return (
      <Video
        source={{ uri: clipUri }}
        style={{ width: size, height: size }}
        isLooping
        shouldPlay
        isMuted
        resizeMode={ResizeMode.CONTAIN}
      />
    );
  }
  const Component = PET_REGISTRY[species];
  if (!Component) return null;
  return <Component mood={mood} size={size} sad={sad} />;
}
