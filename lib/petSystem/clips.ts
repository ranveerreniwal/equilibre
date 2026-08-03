// ============================================================================
// lib/petSystem/clips.ts — the "drop files in here later" slot for
// pre-rendered 3D animation loops (video clips or sprite-sheet exports of a
// real 3D model), per the "3D look without a live rendering engine"
// decision — live 3D via expo-gl/three.js is unreliable on iOS and
// untestable in this environment, so pre-rendered clips are the path
// instead. Every entry is empty until real clips are sourced; nothing here
// changes any visual today.
// ============================================================================

import { SpeciesId } from './registry';

export type ClipState = 'idle' | 'happy' | 'trick';

// e.g. once you have one: fox: { idle: 'https://your-host/fox-idle.mp4' }.
// Any public URL works — Supabase Storage, Cloudflare R2, wherever you land
// on hosting; lib/petSystem/PetVisual.tsx just needs a plain URL string.
export const PET_CLIPS: Partial<Record<SpeciesId, Partial<Record<ClipState, string>>>> = {};

export function getClipUri(species: SpeciesId, state: ClipState): string | undefined {
  return PET_CLIPS[species]?.[state];
}
