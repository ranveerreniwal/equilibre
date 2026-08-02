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

// Real place/POI search (schools, landmarks, businesses) via Apple's
// MKLocalSearch, run alongside a structured address geocode (CLGeocoder) so
// specific house numbers and street addresses resolve too — the two APIs
// are good at different things and neither alone covers both:
//   - MKLocalSearch's naturalLanguageQuery is Apple's named-place index —
//     great for informal names ("TISB", "my school", a business), but its
//     free-text parsing doesn't reliably resolve a full structured address
//     like "221B Baker Street" the way a dedicated geocoder does.
//   - CLGeocoder.geocodeAddressString resolves structured addresses well
//     but returns nothing for informal place names — the exact opposite gap.
// Both run concurrently and get merged, so a search covers named places AND
// specific addresses without the caller needing to know which kind of query
// they're typing.
public class ExpoPlacesSearchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoPlacesSearch")

    AsyncFunction("searchPlaces") { (query: String, options: PlaceSearchOptions, promise: Promise) in
      let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !trimmed.isEmpty else {
        promise.resolve([PlaceResult]())
        return
      }

      var biasLocation: CLLocation? = nil
      var radius: Double = 0
      var region: MKCoordinateRegion? = nil
      // CLGeocoder.geocodeAddressString(_:in:) wants a CLRegion (CoreLocation),
      // not the MKCoordinateRegion (MapKit) used for MKLocalSearch below —
      // two different frameworks' region types, both needed here.
      var clRegion: CLRegion? = nil
      if let lat = options.latitude, let lng = options.longitude {
        let center = CLLocationCoordinate2D(latitude: lat, longitude: lng)
        radius = options.radiusMeters ?? 50000
        region = MKCoordinateRegion(center: center, latitudinalMeters: radius, longitudinalMeters: radius)
        clRegion = CLCircularRegion(center: center, radius: radius, identifier: "searchBias")
        biasLocation = CLLocation(latitude: lat, longitude: lng)
      }

      let group = DispatchGroup()
      var poiResults: [PlaceResult] = []
      var addressResults: [PlaceResult] = []

      // 1) Named places / businesses / POIs.
      group.enter()
      let request = MKLocalSearch.Request()
      request.naturalLanguageQuery = trimmed
      request.resultTypes = [.pointOfInterest, .address]
      if let region = region { request.region = region }
      let search = MKLocalSearch(request: request)
      search.start { response, _ in
        defer { group.leave() }
        guard let response = response else { return }
        // MKLocalSearch's `region` is only a ranking HINT, not a hard
        // filter — verified empirically: searching "TISB" biased to
        // Bangalore still returned an unrelated place in Himachal Pradesh,
        // hundreds of km away, because the region merely nudges ranking
        // rather than excluding anything. Re-filter by actual distance
        // from the bias point whenever one was given.
        var items = response.mapItems
        if let biasLocation = biasLocation {
          items = items.filter { item in
            CLLocation(latitude: item.placemark.coordinate.latitude, longitude: item.placemark.coordinate.longitude)
              .distance(from: biasLocation) <= radius
          }
        }
        poiResults = items.prefix(10).map { item in
          let result = PlaceResult()
          result.name = item.name ?? trimmed
          result.subtitle = ExpoPlacesSearchModule.formattedAddress(item.placemark)
          result.latitude = item.placemark.coordinate.latitude
          result.longitude = item.placemark.coordinate.longitude
          return result
        }
      }

      // 2) Structured addresses — house numbers, street names.
      group.enter()
      let geocoder = CLGeocoder()
      geocoder.geocodeAddressString(trimmed, in: clRegion) { placemarks, _ in
        defer { group.leave() }
        guard let placemarks = placemarks else { return }
        var filtered = placemarks
        if let biasLocation = biasLocation {
          filtered = placemarks.filter { pm in
            guard let loc = pm.location else { return false }
            return loc.distance(from: biasLocation) <= radius
          }
        }
        addressResults = filtered.prefix(10).compactMap { pm -> PlaceResult? in
          guard let loc = pm.location else { return nil }
          let streetLine = [pm.subThoroughfare, pm.thoroughfare].compactMap { $0 }.joined(separator: " ")
          let result = PlaceResult()
          result.name = streetLine.isEmpty ? (pm.name ?? trimmed) : streetLine
          result.subtitle = [pm.locality, pm.administrativeArea, pm.country].compactMap { $0 }.joined(separator: ", ")
          result.latitude = loc.coordinate.latitude
          result.longitude = loc.coordinate.longitude
          return result
        }
      }

      group.notify(queue: .main) {
        // Addresses first when the query looks address-shaped (contains a
        // digit, e.g. a house number) — otherwise POIs first, since most
        // trigger-location searches are named places, not addresses.
        let looksLikeAddress = trimmed.rangeOfCharacter(from: .decimalDigits) != nil
        let ordered = looksLikeAddress ? addressResults + poiResults : poiResults + addressResults
        // De-dupe near-identical coordinates — both searches can surface
        // the same real-world spot. ~11m precision at the equator, close
        // enough to call "the same place" for a trigger-location pin.
        var seen = Set<String>()
        var merged: [PlaceResult] = []
        for r in ordered {
          let key = "\(String(format: "%.4f", r.latitude)),\(String(format: "%.4f", r.longitude))"
          if seen.contains(key) { continue }
          seen.insert(key)
          merged.append(r)
          if merged.count >= 10 { break }
        }
        promise.resolve(merged)
      }
    }
  }

  private static func formattedAddress(_ placemark: MKPlacemark) -> String? {
    let parts = [placemark.locality, placemark.administrativeArea, placemark.country].compactMap { $0 }
    return parts.isEmpty ? nil : parts.joined(separator: ", ")
  }
}
