// ============================================================================
// lib/audioPlayer.ts — thin helper around expo-audio's imperative
// `createAudioPlayer` API, shared by app/audio.tsx and app/tabs/mind.tsx.
// ----------------------------------------------------------------------------
// expo-audio replaces expo-av's `Audio` (removed/incompatible as of Expo SDK
// 57 — its native module no longer builds against ExpoModulesCore). Unlike
// `Audio.Sound.createAsync`, `createAudioPlayer` is synchronous and doesn't
// await the source finishing loading, so this wraps it in a promise that
// resolves once loaded (mirroring the old await-until-ready behavior) or
// rejects if it never loads — e.g. a dead/403'd track URL — so callers can
// keep their existing try/catch "could not load" handling unchanged.
// ============================================================================

import { createAudioPlayer, AudioPlayer, AudioSource } from 'expo-audio';

const LOAD_TIMEOUT_MS = 12000;

export function createAndLoadPlayer(
  source: AudioSource,
  opts: { loop?: boolean; volume?: number } = {},
): Promise<AudioPlayer> {
  const player = createAudioPlayer(source);
  if (opts.loop !== undefined) player.loop = opts.loop;
  if (opts.volume !== undefined) player.volume = opts.volume;

  return new Promise((resolve, reject) => {
    if (player.isLoaded) {
      player.play();
      resolve(player);
      return;
    }
    const timer = setTimeout(() => {
      sub.remove();
      try { player.remove(); } catch { /* best-effort */ }
      reject(new Error('Audio failed to load'));
    }, LOAD_TIMEOUT_MS);
    const sub = player.addListener('playbackStatusUpdate', (status) => {
      if (status.isLoaded) {
        clearTimeout(timer);
        sub.remove();
        player.play();
        resolve(player);
      }
    });
  });
}

// Best-effort stop + release, mirroring the old stopAsync()+unloadAsync().
export function stopAndRelease(player: AudioPlayer) {
  try {
    player.pause();
    player.remove();
  } catch { /* best-effort — UI already reflects stopped */ }
}
