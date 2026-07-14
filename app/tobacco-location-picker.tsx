// ============================================================================
// app/tobacco-location-picker.tsx — drop a real pin for a Tobacco trigger
// location, on an actual map.
// ----------------------------------------------------------------------------
// Uses react-native-maps' default iOS provider (Apple's own MapKit) — no
// Google Maps API key is configured anywhere in this project, so this never
// requests Google's paid tiles. Centers on the device's current location via
// expo-location (already used elsewhere for Family/Touch Grass) if granted,
// falling back to a wide default region otherwise.
//
// Search box uses expo-location's geocodeAsync — same reasoning as the map
// tiles themselves: it resolves through the OS's own geocoder (Apple's, on
// iOS) rather than a paid Google Places/Geocoding API we have no key for.
//
// Saves straight into TOBACCO_KEY itself (shared AsyncStorage, same key
// app/tobacco.tsx reads) and navigates back, rather than passing data through
// router params — tobacco.tsx re-reads on focus to pick up the change.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { View, Pressable, Platform, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import MapView, { Marker, Region, MapPressEvent, MarkerDragStartEndEvent } from 'react-native-maps';
import * as Location from 'expo-location';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Input, Button, BackButton } from '../lib/ui';
import { Icon } from '../lib/icons';
import { typography } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useLocalState } from '../lib/localStore';
import { TOBACCO_KEY, DEFAULT_TOBACCO, TriggerLocation, TOBACCO_LOCATION_LIMIT } from '../lib/trackers';
import { moderateText } from '../lib/moderation';

// Roughly central India — just a reasonable default frame if location
// permission is denied; the user can still pan/zoom to anywhere.
const FALLBACK_REGION: Region = { latitude: 22.3511, longitude: 78.6677, latitudeDelta: 12, longitudeDelta: 12 };

// Same upgrade as app/tobacco.tsx's normalizeLocations — an older install
// may still have plain string[] here.
function normalizeLocations(locs: unknown[]): TriggerLocation[] {
  return locs.map((l) => (typeof l === 'string' ? { name: l } : (l as TriggerLocation)));
}

export default function TobaccoLocationPicker() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const [tobacco, setTobacco] = useLocalState(TOBACCO_KEY, DEFAULT_TOBACCO);
  const atLimit = normalizeLocations(tobacco.locations).length >= TOBACCO_LOCATION_LIMIT;
  const [initialRegion, setInitialRegion] = useState<Region>(FALLBACK_REGION);
  const [marker, setMarker] = useState<{ latitude: number; longitude: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const mapRef = useRef<MapView>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') return;
        const pos = await Location.getCurrentPositionAsync({});
        const region: Region = {
          latitude: pos.coords.latitude, longitude: pos.coords.longitude,
          latitudeDelta: 0.01, longitudeDelta: 0.01,
        };
        setInitialRegion(region);
        setMarker({ latitude: region.latitude, longitude: region.longitude });
      } catch {
        // No fix available — the fallback region still lets someone pan to
        // find their spot manually.
      }
    })();
  }, []);

  function onMapPress(e: MapPressEvent) {
    setMarker(e.nativeEvent.coordinate);
  }

  function onMarkerDragEnd(e: MarkerDragStartEndEvent) {
    setMarker(e.nativeEvent.coordinate);
  }

  async function runSearch() {
    const text = query.trim();
    if (!text) return;
    setSearching(true);
    try {
      // Apple's on-device geocoder leans on the device's own region to break
      // ties on an ambiguous query — confirmed while testing this feature:
      // "Eiffel Tower, Paris" alone resolved to Paris, Tennessee on a
      // US-region simulator instead of France. This app is built for an
      // Indian audience (₹ throughout, Indian helplines in Support), so a
      // query that doesn't already name a country gets ", India" appended
      // to bias ambiguous matches correctly — a search that already names
      // its own country/region is left exactly as typed.
      const namesARegion = /india|usa|u\.s\.a?\.?|\bunited states\b|\buk\b|united kingdom|canada|australia|pakistan|bangladesh|nepal|sri lanka/i.test(text);
      const geocodeQuery = namesARegion ? text : `${text}, India`;
      const results = await Location.geocodeAsync(geocodeQuery);
      if (results.length === 0) {
        show('Could not find that place — try being more specific.', 'error');
        return;
      }
      const { latitude, longitude } = results[0];
      const region: Region = { latitude, longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 };
      setMarker({ latitude, longitude });
      mapRef.current?.animateToRegion(region, 400);
    } catch {
      show('Search failed — check your connection and try again.', 'error');
    } finally {
      setSearching(false);
    }
  }

  function saveMarker() {
    if (!marker) return show('Tap the map to drop a pin first.', 'error');
    if (atLimit) return show(`You've reached the ${TOBACCO_LOCATION_LIMIT}-spot limit — remove one first`, 'error');
    prompt('Name this spot', 'e.g. "Outside school"', (text) => {
      const name = text?.trim();
      if (!name) return;
      if (moderateText(name).blocked) return show("That name doesn't fit here — try something else.", 'error');
      setSaving(true);
      let saved = false;
      setTobacco((prev) => {
        const current = normalizeLocations(prev.locations);
        if (current.length >= TOBACCO_LOCATION_LIMIT) return prev;
        saved = true;
        return {
          ...prev,
          locations: [...current, { name, lat: marker.latitude, lng: marker.longitude } as TriggerLocation],
        };
      });
      setSaving(false);
      if (!saved) return show(`You've reached the ${TOBACCO_LOCATION_LIMIT}-spot limit — remove one first`, 'error');
      show('Location saved', 'success');
      router.back();
    });
  }

  // react-native-maps has no working web renderer (MapView resolves to a
  // blank placeholder there, and Marker has no web variant at all) — rather
  // than let someone land on a dead screen, app/tobacco.tsx already skips
  // offering this route on web, but this guard covers anyone who reaches it
  // directly (a bookmark, a shared link, back-forward cache).
  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1, backgroundColor: palette.bg, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
        <View style={styles.backWrapStatic}>
          <BackButton onPress={() => router.back()} />
        </View>
        <Icon name="pin" size={32} color={palette.textMuted} />
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 18, color: palette.text, marginTop: 14, textAlign: 'center' }}>
          Map picker isn't available on web
        </Text>
        <Text variant="muted" style={{ textAlign: 'center', marginTop: 8, maxWidth: 280 }}>
          Go back and use "Type a name" to add a trigger location instead — the map picker needs the iOS app.
        </Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <Feedback />
      <Prompt />
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFillObject}
        initialRegion={initialRegion}
        onPress={onMapPress}
      >
        {marker && <Marker coordinate={marker} draggable onDragEnd={onMarkerDragEnd} pinColor="#FF5C93" />}
      </MapView>

      <View style={styles.topWrap}>
        <BackButton onPress={() => router.back()} />
        <Input
          placeholder="Search for a place..."
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={runSearch}
          returnKeyType="search"
          style={{ marginVertical: 0, flex: 1 }}
        />
        <Pressable
          onPress={runSearch}
          disabled={searching}
          hitSlop={4}
          style={[styles.searchBtn, { backgroundColor: palette.surface, borderColor: palette.border, opacity: searching ? 0.5 : 1 }]}
        >
          <Icon name="search" size={18} color={palette.accent} />
        </Pressable>
      </View>

      <View style={styles.bottomWrap}>
        <View style={[styles.hint, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ fontSize: 12.5, color: palette.textMuted, textAlign: 'center' }}>
            {atLimit
              ? `You've reached the ${TOBACCO_LOCATION_LIMIT}-spot limit — remove one on the Tobacco screen first.`
              : marker ? 'Drag the pin to fine-tune, or tap elsewhere on the map.' : 'Tap anywhere on the map to drop a pin.'}
          </Text>
        </View>
        <Button
          title={atLimit ? `Limit reached (${TOBACCO_LOCATION_LIMIT})` : 'Save this spot'}
          onPress={saveMarker}
          loading={saving}
          disabled={!marker || atLimit}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backWrapStatic: { position: 'absolute', top: 60, left: 20 },
  topWrap: {
    position: 'absolute', top: 60, left: 20, right: 20,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  searchBtn: {
    width: 38, height: 38, borderRadius: 19, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  bottomWrap: { position: 'absolute', bottom: 30, left: 20, right: 20 },
  hint: { borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 10 },
});
