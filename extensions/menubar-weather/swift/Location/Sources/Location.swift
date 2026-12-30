import CoreLocation
import RaycastSwiftMacros

struct KLocation: Codable {
    var latitude: Double
    var longitude: Double
    var thoroughfare: String?  // street name
    var subThoroughfare: String?  // house number
    var locality: String?  // city
    var subLocality: String?  // areas in the city
    var administrativeArea: String?  // state or province
    var subAdministrativeArea: String?  // state or sub-provincial administrations
    var postalCode: String?  // postal code
    var country: String?  // country
    var countryCode: String?  // country code
}

enum LocationError: LocalizedError {
    case geocodingFailed
    case locationDenied
    case locationUnavailable(String)
    case locationTimedOut
    case invalidProximityValue
    case other(Error)

    var errorDescription: String? {
        switch self {
        case .geocodingFailed:
            return "Could not find the configured address."
        case .locationDenied:
            return "Location access denied. Allow Menubar Weather Location in System Settings → Privacy & Security → Location Services."
        case .locationUnavailable(let reason):
            return "Could not get the current location: \(reason)"
        case .locationTimedOut:
            return "Timed out while waiting for the current location."
        case .invalidProximityValue:
            return "Invalid proximity value."
        case .other(let error):
            return error.localizedDescription
        }
    }
}

@raycast @MainActor func getCurrentLocation() async throws -> KLocation {
    let location = try OneShotLocator().locate(timeout: 60)
    let latitude = rounded(location.coordinate.latitude)
    let longitude = rounded(location.coordinate.longitude)
    let approximateLocation = CLLocation(latitude: latitude, longitude: longitude)
    let placemark = try? await CLGeocoder().reverseGeocodeLocation(approximateLocation).first
    return KLocation(
        latitude: latitude,
        longitude: longitude,
        thoroughfare: placemark?.thoroughfare,
        subThoroughfare: placemark?.subThoroughfare,
        locality: placemark?.locality,
        subLocality: placemark?.subLocality,
        administrativeArea: placemark?.administrativeArea,
        subAdministrativeArea: placemark?.subAdministrativeArea,
        postalCode: placemark?.postalCode,
        country: placemark?.country,
        countryCode: placemark?.isoCountryCode
    )
}

/// Round coordinates to roughly 1 km before sending them to the weather provider.
private func rounded(_ value: Double) -> Double {
    (value * 100).rounded() / 100
}

/// Runs from the location helper app so macOS can prompt for and grant Location Services access.
final class OneShotLocator: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var result: Result<CLLocation, LocationError>?
    private var requested = false

    func locate(timeout: TimeInterval) throws -> CLLocation {
        manager.delegate = self
        // Weather only needs a neighborhood-level fix; avoid requesting precise location.
        manager.desiredAccuracy = kCLLocationAccuracyReduced
        handleAuthorization()

        let deadline = Date().addingTimeInterval(timeout)
        while result == nil && Date() < deadline {
            RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.1))
        }

        switch result {
        case .success(let location):
            return location
        case .failure(let error):
            throw error
        case nil:
            throw LocationError.locationTimedOut
        }
    }

    private func handleAuthorization() {
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestWhenInUseAuthorization()
        case .denied, .restricted:
            result = .failure(.locationDenied)
        default:
            if !requested {
                requested = true
                manager.requestLocation()
            }
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if result == nil { handleAuthorization() }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        if let location = locations.last { result = .success(location) }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if (error as? CLError)?.code == .denied {
            result = .failure(.locationDenied)
        } else {
            result = .failure(.locationUnavailable(error.localizedDescription))
        }
    }
}

@raycast func getLocationFromAddress(address: String) async throws -> KLocation {
    let geocoder = CLGeocoder()
    let geocodedPlacemarks = try await geocoder.geocodeAddressString(address)
    guard let placemark = geocodedPlacemarks.first, let location = placemark.location else {
        throw LocationError.geocodingFailed
    }
    return KLocation(
        latitude: location.coordinate.latitude,
        longitude: location.coordinate.longitude,
        thoroughfare: placemark.thoroughfare,
        subThoroughfare: placemark.subThoroughfare,
        locality: placemark.locality,
        subLocality: placemark.subLocality,
        administrativeArea: placemark.administrativeArea,
        subAdministrativeArea: placemark.subAdministrativeArea,
        postalCode: placemark.postalCode,
        country: placemark.country,
        countryCode: placemark.isoCountryCode
    )
}


