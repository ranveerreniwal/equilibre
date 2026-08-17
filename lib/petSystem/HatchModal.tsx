// ============================================================================
// lib/petSystem/HatchModal.tsx — the full hatch drama: egg wobbles with
// anticipation while hatch_egg() runs in the background, then cracks open
// into a rarity-tinted particle burst (HatchBurst.tsx) with the real species
// component springing in, haptics escalating with rarity (lib/haptics.ts).
// ----------------------------------------------------------------------------
// The network call and the anticipation animation run concurrently (not
// sequentially) so the "insta-hatch" case (fast network) still gets the full
// wobble for effect, and the reveal never triggers before the real species
// is known — the animation always waits on both.
// ============================================================================

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { View, Text, Animated, Easing, Modal, StyleSheet } from 'react-native';
import { createAudioPlayer } from 'expo-audio';
import { Button } from '../ui';
import { colors, typography } from '../theme';
import { haptics } from '../haptics';
import { hatchEgg, UserEgg, UserPet } from './petStore';
import { SPECIES_INFO, PET_REGISTRY } from './registry';
import { RARITY_LABEL, RARITY_GLOW, RARITY_BURST_COUNT, SHINY_RAINBOW } from './rarity';
import { ShinyAura } from './ShinyAura';

// Mixkit Sound Effects Free License (https://mixkit.co/license/#sfxFree),
// same sourcing as the rest of this app's audio (lib/tobaccoFacts.ts's
// neighbors, app/audio.tsx) — "Magic glitter shot," verified reachable.
const HATCH_SOUND_URI = 'https://assets.mixkit.co/active_storage/sfx/2063/2063-preview.mp3';

function playHatchSound() {
  // Fire-and-forget: createAudioPlayer is synchronous (unlike expo-av's
  // awaited createAsync), so play() is called immediately and the native
  // side starts playback once the source finishes loading.
  try {
    const player = createAudioPlayer({ uri: HATCH_SOUND_URI });
    player.volume = 0.7;
    player.play();
    // Release once playback finishes so it doesn't leak.
    const sub = player.addListener('playbackStatusUpdate', (status) => {
      if (status.isLoaded && status.didJustFinish) {
        sub.remove();
        try { player.remove(); } catch { /* best-effort */ }
      }
    });
  } catch { /* best-effort — a missing sound shouldn't block the reveal */ }
}
import { HatchBurst } from './HatchBurst';

const WOBBLE_MS = 1300;

function rarityHaptic(rarity: keyof typeof RARITY_LABEL, isShiny: boolean) {
  if (rarity === 'legendary') {
    haptics.success();
    setTimeout(() => haptics.success(), 220);
  } else if (rarity === 'ultra_rare') {
    haptics.success();
  } else if (rarity === 'rare' || rarity === 'uncommon') {
    haptics.tap();
  }
  // common: no extra haptic beyond the Button's own tap that opened this.

  // Shiny stacks its own escalating triple-buzz on top of whatever rarity
  // already did, so a Shiny Common still feels like something happened.
  if (isShiny) {
    setTimeout(() => haptics.success(), 420);
    setTimeout(() => haptics.success(), 560);
  }
}

export function HatchModal({ egg, onDone, onError }: { egg: UserEgg | null; onDone: (pet: UserPet) => void; onError: (msg: string) => void }) {
  const [phase, setPhase] = useState<'wobble' | 'reveal'>('wobble');
  const [pet, setPet] = useState<UserPet | null>(null);
  const wobble = useRef(new Animated.Value(0)).current;
  const eggScale = useRef(new Animated.Value(1)).current;
  const petScale = useRef(new Animated.Value(0.2)).current;
  const glowOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!egg) return;
    setPhase('wobble');
    setPet(null);
    wobble.setValue(0);
    eggScale.setValue(1);
    petScale.setValue(0.2);
    glowOpacity.setValue(0);

    const wobbleLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(wobble, { toValue: 1, duration: 140, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(wobble, { toValue: -1, duration: 140, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    wobbleLoop.start();
    Animated.loop(
      Animated.sequence([
        Animated.timing(glowOpacity, { toValue: 0.7, duration: 380, useNativeDriver: true }),
        Animated.timing(glowOpacity, { toValue: 0.2, duration: 380, useNativeDriver: true }),
      ]),
    ).start();

    const minDelay = new Promise<void>((resolve) => setTimeout(resolve, WOBBLE_MS));
    Promise.all([hatchEgg(egg.id), minDelay]).then(([res]) => {
      wobbleLoop.stop();
      if (!res.ok) {
        onError(res.error);
        return;
      }
      setPet(res.data);
      Animated.sequence([
        Animated.timing(eggScale, { toValue: 0, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]).start(() => {
        setPhase('reveal');
        rarityHaptic(res.data.rarity, res.data.is_shiny);
        playHatchSound();
        Animated.spring(petScale, { toValue: 1, friction: 5, tension: 60, useNativeDriver: true }).start();
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [egg]);

  if (!egg) return null;
  const glowColor = RARITY_GLOW[pet?.rarity ?? egg.rarity_tier];
  // Shiny bursts bigger and in the full rainbow instead of the rarity's
  // single tint — a Shiny Common still out-dazzles a plain Legendary.
  const burstCount = Math.round(RARITY_BURST_COUNT[pet?.rarity ?? egg.rarity_tier] * (pet?.is_shiny ? 1.6 : 1));
  const RevealComponent = pet ? PET_REGISTRY[pet.species_key] : null;

  return (
    <Modal transparent visible animationType="fade">
      <View style={styles.overlay}>
        <Animated.View style={[styles.glow, { backgroundColor: glowColor, opacity: phase === 'wobble' ? glowOpacity : 0.35 }]} />

        {phase === 'wobble' && (
          <Animated.Text
            style={[
              styles.egg,
              {
                transform: [
                  { rotate: wobble.interpolate({ inputRange: [-1, 1], outputRange: ['-12deg', '12deg'] }) },
                  { scale: eggScale },
                ],
              },
            ]}
          >
            🥚
          </Animated.Text>
        )}

        {phase === 'reveal' && pet && RevealComponent && (
          <>
            <HatchBurst color={glowColor} colors={pet.is_shiny ? SHINY_RAINBOW : undefined} count={burstCount} />
            <Animated.View style={{ transform: [{ scale: petScale }], alignItems: 'center' }}>
              <ShinyAura shiny={pet.is_shiny} size={160}>
                <Suspense fallback={<Text style={styles.egg}>{SPECIES_INFO[pet.species_key].emoji}</Text>}>
                  <RevealComponent mood="happy" size={140} />
                </Suspense>
              </ShinyAura>
              {pet.is_shiny && <Text style={styles.shinyLabel}>✨ SHINY! ✨</Text>}
              <Text style={styles.rarityLabel}>{RARITY_LABEL[pet.rarity]}!</Text>
              <Text style={styles.petName}>{pet.nickname}</Text>
              <Button title="Nice!" fullWidth={false} onPress={() => onDone(pet)} style={{ marginTop: 20, alignSelf: 'center' }} />
            </Animated.View>
          </>
        )}

        {phase === 'wobble' && (
          <Text style={styles.waitText}>Hatching...</Text>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(20,10,15,0.94)', alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  egg: { fontSize: 90 },
  waitText: { color: 'rgba(255,255,255,.7)', fontFamily: typography.mono, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', marginTop: 24 },
  shinyLabel: { color: '#FFD866', fontFamily: typography.serifSemiBold, fontSize: 16, marginTop: 10, textAlign: 'center', letterSpacing: 1 },
  rarityLabel: { color: '#fff', fontFamily: typography.serifSemiBold, fontSize: 24, marginTop: 14, textAlign: 'center' },
  petName: { color: 'rgba(255,255,255,.85)', fontFamily: typography.serif, fontSize: 16, marginTop: 4 },
});
