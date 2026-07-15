import ExpoModulesCore
import MapKit
import CoreLocation

// Disable swiftlint for redundant_optional_initialization. Optional initialization
// with nil is necessary for the Record constructors to work.
// swiftlint:disable redundant_optional_initialization
internal struct PlaceSearchOptions: Record {
  @Field
  var latitude: Double? = nil

  @Field
  var longitude: Double? = nil

  @Field
  var radiusMeters: Double? = nil
}

internal struct PlaceResult: Record {
  @Field
  var name: String = ""

  @Field
  var subtitle: String? = nil

  @Field
  var latitude: Double = 0

  @Field
  var longitude: Double = 0
}

// Real place/POI search (schools, landmarks, businesses — not just structured
// addresses) via Apple's MKLocalSearch. This is deliberately a different API
// from expo-location's geocodeAsync (CLGeocoder): CLGeocoder resolves
// structured addresses and returns nothing for informal names like "TISB" or
// "my school" — MKLocalSearch is Apple's actual named-place search index.
public class ExpoPlacesSearchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoPlacesSearch")

    AsyncFunction("searchPlaces") { (query: String, options: PlaceSearchOptions, promise: Promise) in
      let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !trimmed.isEmpty else {
        promise.resolve([PlaceResult]())
        return
      }

      let request = MKLocalSearch.Request()
      request.naturalLanguageQuery = trimmed
      request.resultTypes = [.pointOfInterest, .address]

      // MKLocalSearch's `region` is only a ranking HINT, not a hard filter —
      // verified empirically: searching "TISB" biased to Bangalore still
      // returned an unrelated place in Himachal Pradesh, hundreds of km away,
      // because the region merely nudges ranking rather than excluding
      // anything. So we re-filter the results ourselves below by actual
      // distance from the bias point whenever one was given.
      var biasLocation: CLLocation? = nil
      var radius: Double = 0
      if let lat = options.latitude, let lng = options.longitude {
        let center = CLLocationCoordinate2D(latitude: lat, longitude: lng)
        radius = options.radiusMeters ?? 50000
        request.region = MKCoordinateRegion(center: center, latitudinalMeters: radius, longitudinalMeters: radius)
        biasLocation = CLLocation(latitude: lat, longitude: lng)
      }

      let search = MKLocalSearch(request: request)
      search.start { response, error in
        if let error = error {
          promise.reject("ERR_PLACES_SEARCH", error.localizedDescription)
          return
        }
        guard let response = response else {
          promise.resolve([PlaceResult]())
          return
        }

        var items = response.mapItems
        if let biasLocation = biasLocation {
          items = items.filter { item in
            let itemLocation = CLLocation(latitude: item.placemark.coordinate.latitude, longitude: item.placemark.coordinate.longitude)
            return itemLocation.distance(from: biasLocation) <= radius
          }
        }

        let results: [PlaceResult] = items.prefix(10).map { item in
          let result = PlaceResult()
          result.name = item.name ?? trimmed
          result.subtitle = ExpoPlacesSearchModule.formattedAddress(item.placemark)
          result.latitude = item.placemark.coordinate.latitude
          result.longitude = item.placemark.coordinate.longitude
          return result
        }
        promise.resolve(results)
      }
    }
  }

  private static func formattedAddress(_ placemark: MKPlacemark) -> String? {
    let parts = [placemark.locality, placemark.administrativeArea, placemark.country].compactMap { $0 }
    return parts.isEmpty ? nil : parts.joined(separator: ", ")
  }
}
