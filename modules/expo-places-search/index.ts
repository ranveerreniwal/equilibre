// ============================================================================
// modules/expo-places-search — local native module wrapping Apple's
// MKLocalSearch, so trigger-location search can find actual named places
// (schools, landmarks, businesses — e.g. "TISB"), not just structured
// addresses. iOS/macOS only: MKLocalSearch has no Android or web equivalent
// here, so callers must not import this on those platforms.
// ============================================================================

export * from './src/ExpoPlacesSearch.types';
import ExpoPlacesSearchModule from './src/ExpoPlacesSearchModule';
import { PlaceResult, PlaceSearchOptions } from './src/ExpoPlacesSearch.types';

export function searchPlaces(query: string, options: PlaceSearchOptions = {}): Promise<PlaceResult[]> {
  return ExpoPlacesSearchModule.searchPlaces(query, options);
}
