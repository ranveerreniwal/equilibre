export interface PlaceSearchOptions {
  // Bias results toward this coordinate (e.g. the map's current center) —
  // without it MKLocalSearch searches with no regional preference at all.
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
}

export interface PlaceResult {
  name: string;
  subtitle?: string;
  latitude: number;
  longitude: number;
}
