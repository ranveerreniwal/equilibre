import { requireNativeModule } from 'expo-modules-core';
import { PlaceResult, PlaceSearchOptions } from './ExpoPlacesSearch.types';

interface ExpoPlacesSearchModuleType {
  searchPlaces(query: string, options: PlaceSearchOptions): Promise<PlaceResult[]>;
}

export default requireNativeModule<ExpoPlacesSearchModuleType>('ExpoPlacesSearch');
