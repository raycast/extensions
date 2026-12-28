import CoreLocation
import RaycastSwiftMacros

struct CurrentLocation: Codable {
    let latitude: Double
    let longitude: Double
    let locality: String?
    let administrativeArea: String?
    let country: String?
    let countryCode: String?
    let timeZone: String
}

enum CurrentLocationError: LocalizedError {
    case denied
    case unavailable(String)
    case timedOut

    var errorDescription: String? {
        switch self {
        case .denied:
            return "Location access was denied. Allow Sun/Moon Times Location in System Settings → Privacy & Security → Location Services."
        case .unavailable(let reason):
            return "Could not get the current location: \(reason)"
        case .timedOut:
            return "Timed out while waiting for the current location."
        }
    }
}

@raycast @MainActor func getCurrentLocation() async throws -> CurrentLocation {
    let location = try OneShotLocator().locate(timeout: 60)
    let placemark = try? await CLGeocoder().reverseGeocodeLocation(location).first
    // Round to roughly 1 km before persisting the current location as a favorite.
    let latitude = (location.coordinate.latitude * 100).rounded() / 100
    let longitude = (location.coordinate.longitude * 100).rounded() / 100

    return CurrentLocation(
        latitude: latitude,
        longitude: longitude,
        locality: placemark?.locality,
        administrativeArea: placemark?.administrativeArea,
        country: placemark?.country,
        countryCode: placemark?.isoCountryCode,
        timeZone: placemark?.timeZone?.identifier ?? TimeZone.current.identifier
    )
}

/// One-shot location access keeps the visible widget fresh without a background polling loop.
final class OneShotLocator: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var result: Result<CLLocation, CurrentLocationError>?
    private var requested = false

    func locate(timeout: TimeInterval) throws -> CLLocation {
        manager.delegate = self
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
            throw CurrentLocationError.timedOut
        }
    }

    private func handleAuthorization() {
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestWhenInUseAuthorization()
        case .denied, .restricted:
            result = .failure(.denied)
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
            result = .failure(.denied)
        } else {
            result = .failure(.unavailable(error.localizedDescription))
        }
    }
}
