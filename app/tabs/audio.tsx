// ============================================================================
// app/tabs/audio.tsx — calming ambient sound player.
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
import { ScrollView, View, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Audio } from 'expo-av';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, BackButton } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { useFeedback } from '../../lib/useFeedback';

interface Track { key: string; label: string; glyph: string; uri: string; }

// Real, verified-reachable royalty-free loops (Mixkit Sound Effects Free
// License — https://mixkit.co/license/#sfxFree). The old Pixabay URLs here
// were placeholders that 403'd on every request.
const TRACKS: Track[] = [
  { key: 'rain',    label: 'Gentle Rain',   glyph: '🌧️', uri: 'https://assets.mixkit.co/active_storage/sfx/2393/2393-preview.mp3' },
  { key: 'forest',  label: 'Forest',        glyph: '🌲', uri: 'https://assets.mixkit.co/active_storage/sfx/17/17-preview.mp3' },
  { key: 'waves',   label: 'Ocean Waves',   glyph: '🌊', uri: 'https://assets.mixkit.co/active_storage/sfx/1185/1185-preview.mp3' },
  { key: 'white',   label: 'White Noise',   glyph: '⚪', uri: 'https://assets.mixkit.co/active_storage/sfx/1177/1177-preview.mp3' },
  { key: 'focus',   label: 'Binaural Focus',glyph: '🧠', uri: 'https://assets.mixkit.co/active_storage/sfx/2135/2135-preview.mp3' },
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
    try {
      // If tapping the currently-playing track, stop it.
      if (playing === track.key && sound) {
        await sound.stopAsync();
        await sound.unloadAsync();
        setSound(null);
        setPlaying(null);
        return;
      }
      // Stop any existing track first.
      if (sound) { await sound.unloadAsync(); setSound(null); setPlaying(null); }

      setLoading(track.key);
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: true });
      const { sound: newSound } = await Audio.Sound.createAsync(
        { uri: track.uri },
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
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Calming Sounds</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>Tap to play, tap again to stop. Loops continuously.</Text>

      {TRACKS.map((t) => {
        const isPlaying = playing === t.key;
        const isLoading = loading === t.key;
        return (
          <Pressable
            key={t.key}
            onPress={() => toggle(t)}
            style={[
              styles.row,
              {
                backgroundColor: isPlaying ? palette.accent : palette.surface,
                borderColor: isPlaying ? palette.accent : palette.border,
              },
            ]}
          >
            <Text style={{ fontSize: 26 }}>{t.glyph}</Text>
            <Text style={{
              flex: 1, marginLeft: 14, fontWeight: '700',
              color: isPlaying ? palette.accentInk : palette.text,
            }}>
              {t.label}
            </Text>
            <View style={styles.ctrl}>
              {isLoading ? (
                <Text style={{ color: isPlaying ? palette.accentInk : palette.accent, fontWeight: '700' }}>…</Text>
              ) : (
                <Icon name={isPlaying ? 'pause' : 'play'} size={18} color={isPlaying ? palette.accentInk : palette.accent} />
              )}
            </View>
          </Pressable>
        );
      })}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 10 },
  ctrl: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
});
