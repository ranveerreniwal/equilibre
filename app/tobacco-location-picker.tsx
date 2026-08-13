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
// Search box uses modules/expo-places-search (a local native module wrapping
// Apple's MKLocalSearch) — deliberately NOT expo-location's geocodeAsync,
// which wraps CLGeocoder: a structured-address geocoder that returns nothing
// for informal named places ("TISB", "my school", a business name), which is
// exactly what a trigger-location nickname tends to be. MKLocalSearch is
// Apple's actual named-place index and returns multiple candidates, shown
// here as a real results list rather than jumping straight to a single guess.
//
// Saves straight into TOBACCO_KEY itself (shared AsyncStorage, same key
// app/tobacco.tsx reads) and navigates back, rather than passing data through
// router params — tobacco.tsx re-reads on focus to pick up the change.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { View, Pressable, StyleSheet, Animated } from 'react-native';
import { useRouter } from 'expo-router';
import MapView, { Marker, Region, MapPressEvent, MarkerDragStartEndEvent } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { searchPlaces, PlaceResult } from '../modules/expo-places-search';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Input, Button, BackButton, usePressScale } from '../lib/ui';
import { Icon } from '../lib/icons';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useLocalState } from '../lib/localStore';
import { TOBACCO_KEY, DEFAULT_TOBACCO, TriggerLocation, TOBACCO_LOCATION_LIMIT } from '../lib/trackers';
import { moderateText } from '../lib/moderation';
import { ScreenEnter } from '../lib/ScreenEnter';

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
  // This screen is a full-bleed MapView with no ScrollView/header chrome to
  // inherit a top inset from (every other screen's paddingTop:60 works
  // because it sits inside a ScrollView under the navigator) — a hardcoded
  // top:60 here rendered flush against the notch/Dynamic Island on real
  // devices instead of clearing it. useSafeAreaInsets() is the correct fix
  // for exactly this "content has no inherited safe area" case.
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const searchBtnScale = usePressScale();
  const [tobacco, setTobacco] = useLocalState(TOBACCO_KEY, DEFAULT_TOBACCO);
  const atLimit = normalizeLocations(tobacco.locations).length >= TOBACCO_LOCATION_LIMIT;
  const [initialRegion, setInitialRegion] = useState<Region>(FALLBACK_REGION);
  const [marker, setMarker] = useState<{ latitude: number; longitude: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const mapRef = useRef<MapView>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [selectedName, setSelectedName] = useState('');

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
    setResults([]);
    setSelectedName('');
  }

  function onMarkerDragEnd(e: MarkerDragStartEndEvent) {
    setMarker(e.nativeEvent.coordinate);
    setResults([]);
    setSelectedName('');
  }

  async function runSearch() {
    const text = query.trim();
    if (!text) return;
    setSearching(true);
    setResults([]);
    try {
      // Bias toward the map's current area (current pin, or wherever we
      // centered on load) so e.g. "TISB" finds the Bangalore school rather
      // than a same-named place elsewhere.
      const bias = marker ?? initialRegion;
      const places = await searchPlaces(text, {
        latitude: bias.latitude,
        longitude: bias.longitude,
        radiusMeters: 50000,
      });
      if (places.length === 0) {
        show('Could not find that place — try being more specific.', 'error');
        return;
      }
      setResults(places);
    } catch {
      show('Search failed — check your connection and try again.', 'error');
    } finally {
      setSearching(false);
    }
  }

  function selectResult(place: PlaceResult) {
    const region: Region = { latitude: place.latitude, longitude: place.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 };
    setMarker({ latitude: place.latitude, longitude: place.longitude });
    setSelectedName(place.name);
    setResults([]);
    setQuery(place.name);
    mapRef.current?.animateToRegion(region, 400);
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
    }, 'plain-text', selectedName);
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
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

      <View style={[styles.topWrap, { top: insets.top + 10 }]}>
        <BackButton onPress={() => router.back()} />
        <Input
          placeholder="Search for a place..."
          value={query}
          onChangeText={(t) => { setQuery(t); setResults([]); }}
          onSubmitEditing={runSearch}
          returnKeyType="search"
          style={{ marginVertical: 0, flex: 1 }}
        />
        <Pressable
          onPress={runSearch}
          onPressIn={searchBtnScale.onPressIn}
          onPressOut={searchBtnScale.onPressOut}
          disabled={searching}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="Search"
          style={styles.searchBtnHit}
        >
          <Animated.View
            style={[
              styles.searchBtn,
              { backgroundColor: palette.surface, borderColor: palette.border, opacity: searching ? 0.5 : 1 },
              { transform: [{ scale: searchBtnScale.scale }] },
            ]}
          >
            <Icon name="search" size={18} color={palette.accent} />
          </Animated.View>
        </Pressable>
      </View>

      {results.length > 0 && (
        <View style={[styles.resultsWrap, { top: insets.top + 58, backgroundColor: palette.surface, borderColor: palette.border }]}>
          {results.map((place, i) => (
            <SearchResultRow
              key={`${place.name}-${place.latitude}-${place.longitude}`}
              place={place}
              showTopBorder={i > 0}
              onPress={() => selectResult(place)}
            />
          ))}
        </View>
      )}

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
    </ScreenEnter>
  );
}

// SearchResultRow — extracted out of the results.map() above so each row
// gets its own usePressScale() instance (a single shared scale value would
// animate every search result together on any one tap).
function SearchResultRow({
  place,
  showTopBorder,
  onPress,
}: {
  place: PlaceResult;
  showTopBorder: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut}>
      <Animated.View
        style={[
          styles.resultRow,
          showTopBorder && { borderTopWidth: 1, borderTopColor: palette.border },
          { transform: [{ scale }] },
        ]}
      >
        <Icon name="pin" size={16} color={palette.accent} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: palette.text, fontWeight: '600' }} numberOfLines={1}>{place.name}</Text>
          {!!place.subtitle && (
            <Text variant="muted" style={{ fontSize: 12 }} numberOfLines={1}>{place.subtitle}</Text>
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topWrap: {
    position: 'absolute', left: 20, right: 20,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  // searchBtnHit keeps the fixed 38x38 hit-target sizing on the Pressable
  // itself (matches Button's own fullWidth-on-web reasoning: sizing stays on
  // the real layout box); searchBtn holds the visual styling that now lives
  // on the inner Animated.View for the press-scale transform.
  searchBtnHit: { width: 38, height: 38 },
  searchBtn: {
    width: 38, height: 38, borderRadius: 19, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  resultsWrap: {
    position: 'absolute', left: 20, right: 20,
    borderWidth: 1, borderRadius: 14, overflow: 'hidden',
  },
  resultRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 12, paddingHorizontal: 14,
  },
  bottomWrap: { position: 'absolute', bottom: 30, left: 20, right: 20 },
  hint: { borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 10 },
});
