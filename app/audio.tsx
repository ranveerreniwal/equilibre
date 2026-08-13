// ============================================================================
// app/audio.tsx — calming ambient sound player.
// ----------------------------------------------------------------------------
// A looping ambient player (rain, forest, waves, white noise, binaural focus).
// Uses expo-av's Audio to stream/loop a track with play/pause. Tracks point at
// royalty-free loop URLs you can swap for your own hosted files; if a track
// can't load, we surface a gentle message rather than crashing.
//
// NOTE: bundle your own audio files under assets/audio and switch `uri` to
// require(...) for fully offline playback. URLs are used here as placeholders
// so the player is functional out of the box.
// ============================================================================

import React, { useEffect, useState } from 'react';
import { ScrollView, View, Pressable, StyleSheet, Animated } from 'react-native';
import { useRouter } from 'expo-router';
import { Audio } from 'expo-av';
import { useTheme } from '../lib/ThemeProvider';
import { Text, BackButton, usePressScale } from '../lib/ui';
import { Icon } from '../lib/icons';
import { useFeedback } from '../lib/useFeedback';
import { ScreenEnter } from '../lib/ScreenEnter';

// `local` (a require()'d module) takes priority over `uri` when set — used
// for brown-noise, which is bundled directly rather than fetched, since it's
// a generated signal (see assets/audio/brown-noise.wav) with no stock source.
interface Track { key: string; label: string; glyph: string; uri?: string; local?: number; }

// Real, verified-reachable royalty-free loops (Mixkit Sound Effects Free
// License — https://mixkit.co/license/#sfxFree — and Mixkit's separate,
// equally no-cost Music license for the lo-fi track). The old Pixabay URLs
// here were placeholders that 403'd on every request.
const TRACKS: Track[] = [
  { key: 'rain',    label: 'Gentle Rain',   glyph: '🌧️', uri: 'https://assets.mixkit.co/active_storage/sfx/2393/2393-preview.mp3' },
  { key: 'forest',  label: 'Forest',        glyph: '🌲', uri: 'https://assets.mixkit.co/active_storage/sfx/17/17-preview.mp3' },
  { key: 'waves',   label: 'Ocean Waves',   glyph: '🌊', uri: 'https://assets.mixkit.co/active_storage/sfx/1185/1185-preview.mp3' },
  // ❄️/🐻 replace the previous flat solid-color circle glyphs (⚪/🟤) — every
  // other track uses a detailed pictorial emoji, and a plain colored dot
  // read as a missing/placeholder icon rather than intentional art.
  { key: 'white',   label: 'White Noise',   glyph: '❄️', uri: 'https://assets.mixkit.co/active_storage/sfx/1177/1177-preview.mp3' },
  { key: 'focus',   label: 'Binaural Focus',glyph: '🧠', uri: 'https://assets.mixkit.co/active_storage/sfx/2135/2135-preview.mp3' },
  // Dark Noise Generator: deeper, more textured soundscapes for focus/wind-down.
  { key: 'brown',   label: 'Brown Noise',   glyph: '🐻', local: require('../assets/audio/brown-noise.wav') },
  { key: 'coffee',  label: 'Coffee Shop',   glyph: '☕', uri: 'https://assets.mixkit.co/active_storage/sfx/444/444-preview.mp3' },
  { key: 'lofi',    label: 'Lo-Fi Beats',   glyph: '🎧', uri: 'https://assets.mixkit.co/music/135/135.mp3' },
];

export default function AudioScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);

  // Clean up on unmount so audio doesn't leak.
  useEffect(() => {
    return () => { if (sound) sound.unloadAsync(); };
  }, [sound]);

  async function toggle(track: Track) {
    // Stop path: reset UI state FIRST, native stop/unload best-effort after
    // — same fix as app/tabs/mind.tsx's toggleTrack(). Awaiting the native
    // calls before clearing state meant a flaky stopAsync()/unloadAsync()
    // (caught below, showing the wrong "Could not load that track" message)
    // left playing/sound untouched, so the tile still read as "active" and
    // tapping it again just re-threw the same way — a track that could
    // start but never be turned off from the UI.
    if (playing === track.key && sound) {
      const toStop = sound;
      setSound(null);
      setPlaying(null);
      try { await toStop.stopAsync(); await toStop.unloadAsync(); } catch { /* best-effort; UI already reflects stopped */ }
      return;
    }
    try {
      // Same reasoning: a failure unloading the PREVIOUS track shouldn't
      // block starting the new one.
      if (sound) {
        try { await sound.unloadAsync(); } catch { /* best-effort */ }
        setSound(null);
        setPlaying(null);
      }

      setLoading(track.key);
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: true });
      const { sound: newSound } = await Audio.Sound.createAsync(
        track.local ?? { uri: track.uri! },
        { shouldPlay: true, isLooping: true, volume: 0.8 },
      );
      setSound(newSound);
      setPlaying(track.key);
    } catch {
      show('Could not load that track', 'error');
    } finally {
      setLoading(null);
    }
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Calming Sounds</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>Tap to play, tap again to stop. Loops continuously.</Text>

      {TRACKS.map((t) => (
        <TrackRow
          key={t.key}
          track={t}
          isPlaying={playing === t.key}
          isLoading={loading === t.key}
          onToggle={() => toggle(t)}
        />
      ))}

      </ScrollView>
    </ScreenEnter>
  );
}

// TrackRow — extracted out of the TRACKS.map() above so each row gets its
// own usePressScale() instance (a single shared scale value would animate
// every track row together on any one tap).
function TrackRow({
  track,
  isPlaying,
  isLoading,
  onToggle,
}: {
  track: Track;
  isPlaying: boolean;
  isLoading: boolean;
  onToggle: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onToggle} onPressIn={onPressIn} onPressOut={onPressOut}>
      <Animated.View
        style={[
          styles.row,
          {
            backgroundColor: isPlaying ? palette.accent : palette.surface,
            borderColor: isPlaying ? palette.accent : palette.border,
            transform: [{ scale }],
          },
        ]}
      >
        <Text style={{ fontSize: 26 }}>{track.glyph}</Text>
        <Text style={{
          flex: 1, marginLeft: 14, fontWeight: '700',
          color: isPlaying ? palette.accentInk : palette.text,
        }}>
          {track.label}
        </Text>
        <View style={styles.ctrl}>
          {isLoading ? (
            <Text style={{ color: isPlaying ? palette.accentInk : palette.accent, fontWeight: '700' }}>…</Text>
          ) : (
            <Icon name={isPlaying ? 'pause' : 'play'} size={18} color={isPlaying ? palette.accentInk : palette.accent} />
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 10 },
  ctrl: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
});
