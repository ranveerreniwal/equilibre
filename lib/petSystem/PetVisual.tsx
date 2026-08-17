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
import { VideoView, useVideoPlayer } from 'expo-video';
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
  // useVideoPlayer must be called unconditionally (rules of hooks); it
  // accepts a null source and simply stays idle when there's no clip.
  const player = useVideoPlayer(clipUri ?? null, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  if (clipUri) {
    return (
      <VideoView
        player={player}
        style={{ width: size, height: size }}
        contentFit="contain"
      />
    );
  }
  const Component = PET_REGISTRY[species];
  if (!Component) return null;
  return <Component mood={mood} size={size} sad={sad} />;
}
