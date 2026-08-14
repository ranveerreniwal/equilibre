// ============================================================================
// app/tabs/pets.tsx — Pets. Adopt-Me-style collect/hatch/grow/trade game
// replacing the old single, local-only Study companion (see
// supabase/migrations/0057_pet_system.sql and lib/petSystem/petStore.ts for
// the server-backed ownership model this screen reads/writes).
// ----------------------------------------------------------------------------
// All 8 species components (lib/petSystem/*.tsx) are reused unchanged — this
// screen is the game/ownership layer around them, not new pet art.
//
// Its own bottom tab (explicit user call, overriding CLAUDE.md's original
// five-tab spec — see app/tabs/_layout.tsx's header for the back-and-forth
// on this). Briefly lived at app/pets.tsx as a You-screen push instead;
// moved back here on direct instruction.
// ============================================================================

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { View, Pressable, Animated, Easing, StyleSheet } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, Pill } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { usePrompt } from '../../lib/usePrompt';
import { useConfirm } from '../../lib/useConfirm';
import { useProfile } from '../../lib/useProfile';
import { PetHandle, PetTrick, PET_TRICKS } from '../../lib/petSystem/motion';
import { SPECIES_INFO, PET_REGISTRY, SpeciesId } from '../../lib/petSystem/registry';
import { RARITY_LABEL, RARITY_GLOW, RarityTier, EGG_TIERS, GROWTH_STAGE_LABEL, CARE_POINTS_PER_STAGE, NEON_LABEL, PETS_NEEDED_TO_COMBINE, SHINY_PREFIX, SHINY_ODDS_LABEL } from '../../lib/petSystem/rarity';
import {
  UserPet, UserEgg, TradeOffer,
  listMyPets, listMyEggs, buyEgg, setActivePet, renamePet, feedPet, FEED_COST, FEED_CARE,
  listTradeOffers, createTradeOffer, cancelTradeOffer, acceptTradeOffer, combineNeon,
  getSuggestedTradePrice,
} from '../../lib/petSystem/petStore';
import { PetWorld, PetSpeciesRow, listWorlds, listSpecies, listMyUnlockedWorlds, unlockWorld } from '../../lib/petSystem/worldStore';
import { WorldSwitcher } from '../../lib/petSystem/WorldSwitcher';
import { HatchModal } from '../../lib/petSystem/HatchModal';
import { NeonGlow } from '../../lib/petSystem/NeonGlow';
import { ShinyAura } from '../../lib/petSystem/ShinyAura';
import { ScreenEnter } from '../../lib/ScreenEnter';

// `nickname` in a species/rarity name string — used everywhere a pet's
// name is shown, so Shiny reads as a real prefix on the name itself
// ("✨ Kiko"), not a separate badge easy to miss.
function petDisplayName(p: Pick<UserPet, 'nickname' | 'is_shiny'>): string {
  return p.is_shiny ? `${SHINY_PREFIX} ${p.nickname}` : p.nickname;
}
import { haptics } from '../../lib/haptics';

function PetFallback({ size, emoji }: { size: number; emoji: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.blushDeep, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
    </View>
  );
}

// A gentle, continuous idle rock — makes an uncracked egg in the Hatchery
// feel alive rather than a static sticker, distinct from HatchModal's much
// bigger anticipation wobble at the actual moment of hatching.
function EggWobble() {
  const rock = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(rock, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(rock, { toValue: -1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <Animated.Text
      style={{
        fontSize: 26,
        transform: [{ rotate: rock.interpolate({ inputRange: [-1, 1], outputRange: ['-6deg', '6deg'] }) }],
      }}
    >
      🥚
    </Animated.Text>
  );
}

export default function Pets() {
  const { palette } = useTheme();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const { profile, refresh: refreshProfile } = useProfile();

  const [pets, setPets] = useState<UserPet[]>([]);
  const [eggs, setEggs] = useState<UserEgg[]>([]);
  const [offers, setOffers] = useState<TradeOffer[]>([]);
  const [worlds, setWorlds] = useState<PetWorld[]>([]);
  const [species, setSpecies] = useState<PetSpeciesRow[]>([]);
  const [unlockedWorldKeys, setUnlockedWorldKeys] = useState<string[]>([]);
  const [selectedWorld, setSelectedWorld] = useState('meadow');
  const [loading, setLoading] = useState(true);
  const petRef = React.useRef<PetHandle>(null);
  const [trickPlaying, setTrickPlaying] = useState(false);
  const [acceptingOfferId, setAcceptingOfferId] = useState<string | null>(null);
  const [offeringPetPicker, setOfferingPetPicker] = useState(false);

  // `loading` previously was declared/set but never read anywhere in this
  // screen's render — no spinner while the initial fetch was in flight, and
  // a failed load silently left pets/eggs/offers at their empty defaults
  // (indistinguishable from "you own nothing yet"), unlike every mutation
  // below which does show(res.error, 'error'). Now doubles as the
  // RefreshControl's pull-to-refresh state, matching Home's pattern.
  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setLoading(true);
    const [petsRes, eggsRes, offersRes, worldsRes, speciesRes, unlockedRes] = await Promise.all([
      listMyPets(), listMyEggs(), listTradeOffers(), listWorlds(), listSpecies(), listMyUnlockedWorlds(),
    ]);
    if (petsRes.ok) setPets(petsRes.data); else show(petsRes.error, 'error');
    if (eggsRes.ok) setEggs(eggsRes.data); else show(eggsRes.error, 'error');
    if (offersRes.ok) setOffers(offersRes.data); else show(offersRes.error, 'error');
    if (worldsRes.ok) setWorlds(worldsRes.data); else show(worldsRes.error, 'error');
    if (speciesRes.ok) setSpecies(speciesRes.data); else show(speciesRes.error, 'error');
    if (unlockedRes.ok) setUnlockedWorldKeys(unlockedRes.data); else show(unlockedRes.error, 'error');
    setLoading(false);
  }, []);
  // Cross-tab sync gap (beta-testing finding, Aug 2026): useProfile() only
  // fetches once on mount, and tab screens stay mounted once visited rather
  // than remounting on every switch — so a Petals spend made on a different
  // already-mounted tab (e.g. the Petals shop on Profile) never showed up
  // here until this screen happened to fully unmount and remount. Every
  // action already local to this screen (buy/hatch/feed/trade) already
  // calls refreshProfile() itself; this covers the case where the spend
  // happened somewhere else entirely.
  useFocusEffect(useCallback(() => { load(); refreshProfile(); }, [load, refreshProfile]));

  const activePet = pets.find((p) => p.id === profile?.activePetId) ?? null;
  const ActivePetComponent = activePet ? PET_REGISTRY[activePet.species_key] : null;
  const activePetWorldAccent = (() => {
    if (!activePet) return null;
    const worldKey = species.find((s) => s.species_key === activePet.species_key)?.world_key;
    return worlds.find((w) => w.key === worldKey)?.theme_accent ?? null;
  })();

  // Neon combining: any group of >=4 Full Grown pets sharing a species AND
  // neon tier (0 or 1 — Mega-Neon, tier 2, is the ceiling) is combinable.
  const combineGroups = React.useMemo(() => {
    const groups = new Map<string, UserPet[]>();
    for (const p of pets) {
      if (p.growth_stage < 4 || p.neon_level >= 2) continue;
      const key = `${p.species_key}:${p.neon_level}`;
      const list = groups.get(key) ?? [];
      list.push(p);
      groups.set(key, list);
    }
    return [...groups.entries()]
      .filter(([, list]) => list.length >= PETS_NEEDED_TO_COMBINE)
      .map(([key, list]) => ({ speciesKey: list[0].species_key, neonLevel: Number(key.split(':')[1]), count: list.length }));
  }, [pets]);

  async function onCombine(speciesKey: UserPet['species_key'], neonLevel: number) {
    const nextLabel = NEON_LABEL[neonLevel + 1];
    confirm(
      `Combine into ${nextLabel}?`,
      `This uses up 4 Full Grown ${SPECIES_INFO[speciesKey].name}s and creates one ${nextLabel} ${SPECIES_INFO[speciesKey].name}. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Combine', onPress: async () => {
            const res = await combineNeon(speciesKey, neonLevel);
            if (!res.ok) return show(res.error, 'error');
            haptics.success();
            show(`You made a ${nextLabel} ${res.data.nickname}!`, 'success');
            load();
          },
        },
      ],
    );
  }

  function doTrick() {
    if (!activePet) return;
    const trick = PET_TRICKS[Math.floor(Math.random() * PET_TRICKS.length)] as PetTrick;
    petRef.current?.playTrick(trick);
    setTrickPlaying(true);
    setTimeout(() => setTrickPlaying(false), 1400);
  }

  const [feeding, setFeeding] = useState(false);
  async function onFeed() {
    if (!activePet || feeding) return;
    setFeeding(true);
    const res = await feedPet(activePet.id);
    setFeeding(false);
    if (!res.ok) return show(res.error, 'error');
    // Same reaction as "Do a trick" — a real per-species trick, not a new
    // bespoke animation, so every species gets a lively feed reaction for
    // free. The care-points gain is the actual point; the trick is flavor.
    const trick = PET_TRICKS[Math.floor(Math.random() * PET_TRICKS.length)] as PetTrick;
    petRef.current?.playTrick(trick);
    setTrickPlaying(true);
    setTimeout(() => setTrickPlaying(false), 1400);
    haptics.success();
    show(`${res.data.nickname} enjoyed that! +${FEED_CARE} care`, 'success');
    load();
    refreshProfile();
  }

  function doRename(pet: UserPet) {
    prompt('Rename your pet', `Give ${pet.nickname} a new name.`, async (text) => {
      const name = text?.trim();
      if (!name) return show("Name can't be empty", 'error');
      const res = await renamePet(pet.id, name.slice(0, 20));
      if (!res.ok) return show(res.error, 'error');
      show('Renamed', 'success');
      load();
    }, 'plain-text', pet.nickname);
  }

  async function onSetActive(pet: UserPet) {
    const res = await setActivePet(pet.id);
    if (!res.ok) return show(res.error, 'error');
    show(`${pet.nickname} is now your companion`, 'success');
    refreshProfile();
  }

  // The actual hatch RPC call + full wobble/crack/reveal animation both live
  // inside HatchModal now — this screen just tracks which egg (if any) is
  // currently being hatched.
  const [hatchingEgg, setHatchingEgg] = useState<UserEgg | null>(null);
  function onHatchDone(pet: UserPet) {
    setHatchingEgg(null);
    load();
    show(`${pet.nickname} joined your collection`, 'success');
  }
  function onHatchError(msg: string) {
    setHatchingEgg(null);
    show(msg, 'error');
  }

  async function onBuyEgg(tier: RarityTier) {
    const cost = EGG_TIERS.find((e) => e.tier === tier)?.cost ?? 0;
    confirm(`Buy a ${RARITY_LABEL[tier]} egg?`, `Costs ${cost} Petals.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Buy', onPress: async () => {
          const res = await buyEgg(selectedWorld, tier);
          if (!res.ok) return show(res.error, 'error');
          show('Egg added to your Hatchery', 'success');
          load();
          refreshProfile();
        },
      },
    ]);
  }

  // No-op today (WorldSwitcher itself renders nothing while worlds.length
  // <= 1), wired up now so a later world's unlock flow needs zero changes
  // here — just a new pet_worlds row.
  function onPressLockedWorld(world: PetWorld) {
    const costLabel = world.unlock_kind === 'petals' ? `Costs ${world.unlock_cost} Petals.`
      : world.unlock_kind === 'streak' ? `Needs a ${world.unlock_streak_days}-day streak.`
      : undefined;
    confirm(`Unlock ${world.name}?`, costLabel, [
      { text: 'Not yet', style: 'cancel' },
      {
        text: 'Unlock', onPress: async () => {
          const res = await unlockWorld(world.key);
          if (!res.ok) return show(res.error, 'error');
          haptics.success();
          show(`${world.name} unlocked!`, 'success');
          setSelectedWorld(world.key);
          load();
          refreshProfile();
        },
      },
    ]);
  }

  // want_species (migration 0080) is the more specific ask now that
  // multiple worlds mean "any Legendary" no longer distinguishes Bao from
  // Pincho — same single free-text prompt, but the input can be either a
  // rarity name or a species name, matched against SPECIES_INFO's display
  // names (the same names users actually see on pet cards) case-insensitively.
  function onOfferTradeBarter(pet: UserPet) {
    prompt(
      'Offer this pet for trade',
      'What do you want in return? A rarity (Common, Rare, ...) or a species name (Bao, Miso, ...). Leave blank for any.',
      async (text) => {
        const trimmed = text?.trim() ?? '';
        if (!trimmed) {
          const res = await createTradeOffer(pet.id, null, null);
          if (!res.ok) return show(res.error, 'error');
          show('Trade offer posted', 'success');
          return load();
        }
        const rarityKey = trimmed.toLowerCase().replace(/[\s-]/g, '_') as RarityTier;
        if (rarityKey in RARITY_LABEL) {
          const res = await createTradeOffer(pet.id, rarityKey, null);
          if (!res.ok) return show(res.error, 'error');
          show('Trade offer posted', 'success');
          return load();
        }
        const speciesMatch = (Object.keys(SPECIES_INFO) as SpeciesId[]).find(
          (k) => SPECIES_INFO[k].name.toLowerCase() === trimmed.toLowerCase(),
        );
        if (speciesMatch) {
          const res = await createTradeOffer(pet.id, null, speciesMatch);
          if (!res.ok) return show(res.error, 'error');
          show('Trade offer posted', 'success');
          return load();
        }
        show('Not a real rarity or species name — try Common/Rare/etc, or a pet name like Bao or Miso.', 'error');
      },
      'plain-text',
    );
  }

  // Market arbitrage (beta-testing feature pass, Aug 2026): sell a pet for
  // Petals instead of bartering pet-for-pet. suggestedTradePrice is a real,
  // live-computed number (migration 0083's suggested_trade_price — current
  // open demand for this species vs. how many exist right now), never a
  // fabricated one; it's a starting suggestion the seller can still
  // override, same as any real marketplace listing price.
  async function onOfferTradeForPetals(pet: UserPet) {
    const suggested = await getSuggestedTradePrice(pet.species_key);
    prompt(
      `Sell ${petDisplayName(pet)} for Petals`,
      suggested != null
        ? `Suggested asking price right now: ${suggested} Petals (based on current demand). Enter your asking price.`
        : 'Enter your asking price in Petals.',
      async (text) => {
        const price = parseInt((text ?? '').trim(), 10);
        if (!Number.isInteger(price) || price <= 0) {
          return show('Enter a whole number of Petals greater than 0.', 'error');
        }
        const res = await createTradeOffer(pet.id, null, null, price);
        if (!res.ok) return show(res.error, 'error');
        show(`Listed for ${price} Petals`, 'success');
        load();
      },
      'plain-text',
      suggested != null ? String(suggested) : '',
      'number-pad',
    );
  }

  function onOfferTrade(pet: UserPet) {
    confirm(`Offer ${petDisplayName(pet)} for trade`, 'Barter it for another pet, or list it for Petals?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sell for Petals', onPress: () => onOfferTradeForPetals(pet) },
      { text: 'Barter for a pet', onPress: () => onOfferTradeBarter(pet) },
    ]);
  }

  function onCancelOffer(offer: TradeOffer) {
    confirm('Cancel this trade offer?', undefined, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel offer', style: 'destructive', onPress: async () => {
          const res = await cancelTradeOffer(offer.id);
          if (!res.ok) return show(res.error, 'error');
          load();
        },
      },
    ]);
  }

  async function onAcceptWith(offer: TradeOffer, myPet: UserPet) {
    setAcceptingOfferId(null);
    setOfferingPetPicker(false);
    const res = await acceptTradeOffer(offer.id, myPet.id);
    if (!res.ok) return show(res.error, 'error');
    show('Trade complete!', 'success');
    load();
    refreshProfile();
  }

  // Buying a Petals-priced listing spends real Petals immediately (unlike
  // the barter path, there's no picking-a-pet step to double as a pause
  // point) — confirmed first since it's the app's one trade path with a
  // real, irreversible cost attached.
  function onBuyWithPetals(offer: TradeOffer) {
    if (!offer.ask_petals) return;
    confirm(
      `Buy for ${offer.ask_petals} Petals?`,
      offer.offer_pet ? `You'll get ${petDisplayName(offer.offer_pet)}.` : undefined,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Buy', onPress: async () => {
            const res = await acceptTradeOffer(offer.id);
            if (!res.ok) return show(res.error, 'error');
            show('Trade complete!', 'success');
            load();
            refreshProfile();
          },
        },
      ],
    );
  }

  // Which species can drop from a given tier in the currently-selected
  // world — replaces the old flat, world-agnostic RARITY_SPECIES lookup now
  // that a second world exists with its own, different, per-tier roster.
  // Also used to filter which egg tiers are even buyable for this world:
  // Coral Cove only has species in 3 of the 5 tiers (common/rare/legendary),
  // so Uncommon/Ultra-Rare eggs must not be offered for it at all — buying
  // one would succeed (spend Petals, insert the egg) but then hatch_egg()
  // has nothing to roll, per migration 0077/0078's design.
  const speciesForTier = useCallback(
    (tier: RarityTier) => species.filter((s) => s.world_key === selectedWorld && s.rarity_tier === tier),
    [species, selectedWorld],
  );
  const availableEggTiers = EGG_TIERS.filter((e) => speciesForTier(e.tier).length > 0);

  const myOpenOffers = offers.filter((o) => o.offer_user_id === profile?.id);
  const othersOpenOffers = offers.filter((o) => o.offer_user_id !== profile?.id);
  const eligibleForAccept = (offer: TradeOffer) =>
    pets.filter((p) =>
      (!offer.want_species || p.species_key === offer.want_species)
      && (!offer.want_rarity || p.rarity === offer.want_rarity),
    );

  // FlashList v2 has no contentContainerStyle (its own docs warn against
  // padding on the list's style prop -- it can mess with recycling), so the
  // screen's edge padding lives on listHeader/listFooter/each grid cell
  // instead of one shared wrap style. Split at the collection grid: the
  // grid tiles themselves are FlashList's data/renderItem/numColumns, so
  // the screen reads as one continuous scroll exactly like the old
  // ScrollView did, just with the collection specifically virtualized.
  const listHeader = (
    <View style={{ paddingTop: 60, paddingHorizontal: 20 }}>
      <Prompt />
      <Confirm />
      <View style={styles.header}>
        <View style={[styles.catLogo, { backgroundColor: colors.rose }]}>
          <Icon name="paw" size={19} color="#fff" />
        </View>
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text, flex: 1 }}>Pets</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="petal" size={16} color={palette.accent} />
          <Text style={{ fontWeight: '700', color: palette.text }}>{profile?.petals ?? 0}</Text>
        </View>
      </View>

      <WorldSwitcher
        worlds={worlds}
        unlockedKeys={unlockedWorldKeys}
        selected={selectedWorld}
        onSelect={setSelectedWorld}
        onPressLocked={onPressLockedWorld}
      />

      <HatchModal egg={hatchingEgg} onDone={onHatchDone} onError={onHatchError} />

      {/* Active pet hero card — bordered in its own world's theme_accent
          once a second world exists, so "Coral Cove"/"Mistwood" reads as
          a real place your companion is from, not just a label. Falls
          back to the default tint card border when the world lookup
          can't resolve (e.g. species data still loading). */}
      <Card
        variant="tint"
        style={{ alignItems: 'center', ...(activePetWorldAccent ? { borderColor: activePetWorldAccent } : null) }}
      >
        <Mini>Your companion</Mini>
        {activePet && ActivePetComponent ? (
          <>
            <ShinyAura shiny={activePet.is_shiny} size={130}>
              <NeonGlow neonLevel={activePet.neon_level} size={130}>
                <Suspense fallback={<PetFallback size={130} emoji={SPECIES_INFO[activePet.species_key].emoji} />}>
                  <ActivePetComponent ref={petRef} mood="happy" size={130} />
                </Suspense>
              </NeonGlow>
            </ShinyAura>
            <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 20, color: palette.text, marginTop: 4 }}>
              {activePet.neon_level > 0 ? `${NEON_LABEL[activePet.neon_level]} ` : ''}{petDisplayName(activePet)}
            </Text>
            <Mini style={{ marginTop: 2 }}>
              {RARITY_LABEL[activePet.rarity]} · {GROWTH_STAGE_LABEL[activePet.growth_stage]}
            </Mini>
            {/* Full Grown is already stated on the line above — this one
                only adds information for a pet still growing (progress
                toward its next stage), so it's skipped once maxed out
                instead of just repeating "Full Grown" a second time
                (confirmed live via Maestro screenshot sweep). */}
            {activePet.growth_stage < 4 && (
              <Mini style={{ marginTop: 2 }}>
                {activePet.care_points % CARE_POINTS_PER_STAGE}/{CARE_POINTS_PER_STAGE} to {GROWTH_STAGE_LABEL[activePet.growth_stage + 1]}
              </Mini>
            )}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <Button
                title={`Feed (${FEED_COST}🌸)`}
                size="sm"
                fullWidth={false}
                onPress={onFeed}
                loading={feeding}
                disabled={trickPlaying || (profile?.petals ?? 0) < FEED_COST}
                style={{ flex: 1 }}
              />
              <Button title="Do a trick" variant="ghost" size="sm" fullWidth={false} onPress={doTrick} disabled={trickPlaying} style={{ flex: 1 }} />
              <Button title="Rename" variant="ghost" size="sm" fullWidth={false} onPress={() => doRename(activePet)} style={{ flex: 1 }} />
            </View>
          </>
        ) : (
          <>
            <PetFallback size={100} emoji="🥚" />
            <Text style={{ color: palette.text, marginTop: 10, textAlign: 'center' }}>No companion yet — hatch an egg below to get started.</Text>
          </>
        )}
      </Card>

      {/* Collection */}
      <SectionLabel>My collection ({pets.length})</SectionLabel>
    </View>
  );

  const listFooter = (
    <View style={{ paddingHorizontal: 20, paddingBottom: 110 }}>
      {combineGroups.length > 0 && (
        <Card variant="tint" style={{ marginTop: 10, borderColor: palette.accent }}>
          <Mini style={{ marginBottom: 8 }}>Ready to combine</Mini>
          <View style={{ gap: 8 }}>
            {combineGroups.map((g) => (
              <View key={`${g.speciesKey}:${g.neonLevel}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: palette.text, flex: 1 }}>
                  {SPECIES_INFO[g.speciesKey].emoji} {g.count} Full Grown {NEON_LABEL[g.neonLevel] || ''} {SPECIES_INFO[g.speciesKey].name}s
                </Text>
                <Button title={`Make ${NEON_LABEL[g.neonLevel + 1]}`} size="sm" fullWidth={false} onPress={() => onCombine(g.speciesKey, g.neonLevel)} />
              </View>
            ))}
          </View>
        </Card>
      )}
      <Mini style={{ marginTop: 6, marginBottom: 4 }}>Tap a pet to make it your companion. Long-press to offer it for trade.</Mini>

      {/* Hatchery */}
      <SectionLabel>Hatchery</SectionLabel>
      {eggs.length > 0 && (
        <Card style={{ marginBottom: 10 }}>
          <Mini style={{ marginBottom: 8 }}>Your eggs — tap to hatch</Mini>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {eggs.map((e) => (
              <Pressable
                key={e.id}
                onPress={() => setHatchingEgg(e)}
                accessibilityRole="button"
                accessibilityLabel={`Hatch ${RARITY_LABEL[e.rarity_tier]} egg`}
                style={{
                  alignItems: 'center', padding: 10, borderRadius: 12, width: 84,
                  backgroundColor: palette.surfaceAlt, borderWidth: 1.5, borderColor: RARITY_GLOW[e.rarity_tier],
                  shadowColor: RARITY_GLOW[e.rarity_tier], shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 0 },
                }}
              >
                <EggWobble />
                <Mini style={{ fontSize: 10, marginTop: 2, color: RARITY_GLOW[e.rarity_tier], fontWeight: '700' }}>{RARITY_LABEL[e.rarity_tier]}</Mini>
              </Pressable>
            ))}
          </View>
        </Card>
      )}
      <Card>
        <Mini style={{ marginBottom: 8 }}>Buy an egg with Petals</Mini>
        <Mini style={{ marginBottom: 8 }}>Every hatch has a {SHINY_ODDS_LABEL} chance of coming out {SHINY_PREFIX} Shiny — a rare, shimmering variant of any species.</Mini>
        <View style={{ gap: 8 }}>
          {availableEggTiers.map(({ tier, cost }) => (
            <Pressable
              key={tier}
              onPress={() => onBuyEgg(tier)}
              accessibilityRole="button"
              accessibilityLabel={`Buy ${RARITY_LABEL[tier]} egg for ${cost} Petals`}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 12, backgroundColor: palette.surfaceAlt, borderWidth: 1, borderColor: palette.border }}
            >
              <View>
                <Text style={{ fontWeight: '700', color: palette.text }}>{RARITY_LABEL[tier]} egg</Text>
                <Mini style={{ fontSize: 11 }}>{speciesForTier(tier).map((s) => s.default_name).join(' or ')}</Mini>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name="petal" size={13} color={palette.accent} />
                <Text style={{ fontWeight: '700', color: palette.accent }}>{cost}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </Card>

      {/* Trade board */}
      <SectionLabel>Trade board</SectionLabel>
      {myOpenOffers.length > 0 && (
        <Card style={{ marginBottom: 10 }}>
          <Mini style={{ marginBottom: 8 }}>Your open offers</Mini>
          {myOpenOffers.map((o) => (
            <View key={o.id} style={styles.offerRow}>
              <Text style={{ color: palette.text, flex: 1 }}>
                {o.offer_pet ? `${SPECIES_INFO[o.offer_pet.species_key].emoji} ${petDisplayName(o.offer_pet)}` : 'Your pet'}
                {o.ask_petals
                  ? ` → asking ${o.ask_petals} Petals`
                  : ` → wants ${o.want_species ? SPECIES_INFO[o.want_species].name : o.want_rarity ? RARITY_LABEL[o.want_rarity] : 'anything'}`}
              </Text>
              <Button title="Cancel" variant="ghost" size="sm" fullWidth={false} onPress={() => onCancelOffer(o)} />
            </View>
          ))}
        </Card>
      )}
      <Card>
        {othersOpenOffers.length === 0 ? (
          <Mini>No open trade offers right now — check back later, or post one of your own by long-pressing a pet above.</Mini>
        ) : othersOpenOffers.map((o) => (
          <View
            key={o.id}
            style={{
              marginBottom: 10, borderLeftWidth: 4, borderLeftColor: o.offer_pet ? RARITY_GLOW[o.offer_pet.rarity] : palette.border,
              backgroundColor: palette.surfaceAlt, borderRadius: 10, padding: 10,
            }}
          >
            <View style={styles.offerRow}>
              <Text style={{ color: palette.text, flex: 1 }}>
                {o.offer_pet ? `${SPECIES_INFO[o.offer_pet.species_key].emoji} ${RARITY_LABEL[o.offer_pet.rarity]} ${petDisplayName(o.offer_pet)}` : 'A pet'}
                {o.ask_petals
                  ? ` → ${o.ask_petals} Petals`
                  : ` → wants ${o.want_species ? SPECIES_INFO[o.want_species].name : o.want_rarity ? RARITY_LABEL[o.want_rarity] : 'anything'}`}
              </Text>
              {o.ask_petals ? (
                <Button title="Buy" size="sm" fullWidth={false} onPress={() => onBuyWithPetals(o)} />
              ) : (
                <Button
                  title="Accept"
                  size="sm"
                  fullWidth={false}
                  onPress={() => { setAcceptingOfferId(o.id); setOfferingPetPicker(true); }}
                />
              )}
            </View>
            {!o.ask_petals && acceptingOfferId === o.id && offeringPetPicker && (
              <View style={{ marginTop: 8, gap: 6 }}>
                <Mini>Offer one of your pets in return:</Mini>
                {eligibleForAccept(o).length === 0 ? (
                  <Mini style={{ color: palette.danger }}>You don't have a pet matching what this offer wants.</Mini>
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {eligibleForAccept(o).map((p) => (
                      <Pill key={p.id} label={`${SPECIES_INFO[p.species_key].emoji} ${p.nickname}`} onPress={() => onAcceptWith(o, p)} />
                    ))}
                  </View>
                )}
                <Button title="Never mind" variant="ghost" size="sm" fullWidth={false} onPress={() => setAcceptingOfferId(null)} />
              </View>
            )}
          </View>
        ))}
      </Card>
    </View>
  );

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <Feedback />
      <FlashList
        style={{ backgroundColor: palette.bg }}
        data={pets}
        keyExtractor={(p) => p.id}
        numColumns={3}
        refreshing={loading}
        onRefresh={() => load(true)}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        ListEmptyComponent={<View style={{ paddingHorizontal: 20 }}><Card><Mini>Your hatched pets will show up here.</Mini></Card></View>}
        renderItem={({ item: p, index }) => {
          const isActive = p.id === profile?.activePetId;
          const glow = RARITY_GLOW[p.rarity];
          // Extra edge margin on the first/last cell of each row of 3 so the
          // grid's outer edges land at the same 20px inset as listHeader/
          // listFooter's paddingHorizontal — the base 5px cell margin alone
          // (styles.gridCell) only gives the right 10px *between* cells.
          const col = index % 3;
          const edgeStyle = col === 0 ? { marginLeft: 15 } : col === 2 ? { marginRight: 15 } : undefined;
          return (
            <View style={[styles.gridCell, edgeStyle]}>
              <Pressable
                onPress={() => (isActive ? doRename(p) : onSetActive(p))}
                onLongPress={() => onOfferTrade(p)}
                accessibilityRole="button"
                accessibilityLabel={`${petDisplayName(p)}, ${RARITY_LABEL[p.rarity]}${isActive ? ', active companion' : ''}`}
                accessibilityHint={isActive ? 'Double tap to rename, long-press to offer for trade' : 'Double tap to set as active companion, long-press to offer for trade'}
                style={{
                  alignItems: 'center', padding: 10, borderRadius: 14,
                  backgroundColor: isActive ? palette.surfaceAlt : palette.surface,
                  borderWidth: isActive ? 2 : 1.5, borderColor: glow,
                  shadowColor: glow, shadowOpacity: isActive ? 0.5 : 0, shadowRadius: 8, shadowOffset: { width: 0, height: 0 },
                }}
              >
                <ShinyAura shiny={p.is_shiny} size={36}>
                  <NeonGlow neonLevel={p.neon_level} size={36}>
                    <Text style={{ fontSize: 30 }}>{SPECIES_INFO[p.species_key].emoji}</Text>
                  </NeonGlow>
                </ShinyAura>
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '700', color: palette.text, marginTop: 4 }}>
                  {p.neon_level > 0 ? `${NEON_LABEL[p.neon_level]} ` : ''}{petDisplayName(p)}
                </Text>
                <Mini style={{ fontSize: 10, color: glow, fontWeight: '700' }}>{RARITY_LABEL[p.rarity]}</Mini>
              </Pressable>
            </View>
          );
        }}
      />
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  catLogo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  offerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // Grid cell spacing: FlashList's numColumns computes each column's width
  // itself (a manual '31%' width, the old flexWrap approach, isn't
  // respected), so inter-item gap moves to margin on each cell instead of
  // the removed flexWrap View's `gap: 10`. Horizontal margin is halved
  // (5+5=10 between cells) with paddingHorizontal 20 - 5 = 15 at the
  // list's outer edge below matching the old grid's flush-with-header
  // left/right alignment closely enough that it isn't a visible seam.
  gridCell: { flex: 1, margin: 5 },
});
