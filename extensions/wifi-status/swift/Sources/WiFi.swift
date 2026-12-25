import CoreLocation
import CoreWLAN
import Foundation
import Network
import RaycastSwiftMacros

// Wi-Fi readings through CoreWLAN. Everything here works without the Location permission except the
// network name (SSID) and the access point address (BSSID): macOS returns nil for those unless the
// calling app may use Location. `wifiNames` therefore runs inside "Wi-Fi Status.app", which
// src/lib/helper-app.ts assembles from this binary (the pattern of the published Geolocation extension).

struct WiFiSnapshot: Encodable {
  /// BSD name of the Wi-Fi interface, e.g. "en0". Nil when the Mac has no Wi-Fi hardware.
  let interfaceName: String?
  let powerOn: Bool
  /// True when the interface is associated with a network.
  let associated: Bool
  let rssi: Int?
  let noise: Int?
  /// Transmit rate in Mbps.
  let txRate: Double?
  /// Transmit power in mW (CoreWLAN transmitPower), nil when not reported.
  let txPower: Int?
  let channel: Int?
  /// "2.4", "5", "6" (GHz) or nil.
  let band: String?
  /// Channel width in MHz.
  let channelWidth: Int?
  /// "802.11ax" etc.
  let phyMode: String?
  let security: String?
  let countryCode: String?
  /// Only set when this process may use Location (inside the helper app).
  let ssid: String?
  let bssid: String?
  /// NWPath: an expensive interface (phone hotspot).
  let expensive: Bool
  /// NWPath: Low Data Mode.
  let constrained: Bool
}

struct NearbyNetwork: Encodable {
  let ssid: String?
  let bssid: String?
  let rssi: Int
  let noise: Int
  let channel: Int
  let band: String?
  let channelWidth: Int?
}

struct NamesResult: Encodable {
  /// "authorized", "denied", "restricted" or "notDetermined".
  let authorization: String
  let ssid: String?
  let bssid: String?
  let networks: [NearbyNetwork]?
}

struct RadarSample: Encodable {
  let t: Double
  let rssi: Int?
  let noise: Int?
  let txRate: Double?
}

enum WiFiError: Error {
  case noInterface
}

// MARK: - Exported functions

/// One reading of the current Wi-Fi connection. Fast (a few ms), safe to call every 2 seconds.
@raycast func wifiSnapshot() async -> WiFiSnapshot {
  let path = await currentPath()
  return snapshot(path: path)
}

/// Scans for nearby networks. Takes 5-7 seconds. Names are nil without the Location permission.
@raycast func scanNetworks() throws -> [NearbyNetwork] {
  guard let interface = CWWiFiClient.shared().interface() else { throw WiFiError.noInterface }
  let networks = try interface.scanForNetworks(withName: nil, includeHidden: true)
  return networks.map(nearby).sorted { $0.rssi > $1.rssi }
}

/// Streams signal readings as JSON lines on stdout, `perSecond` times a second, for `seconds` seconds.
/// The extension reads the lines as they come (Radar), so one process serves the whole session.
@raycast func radarStream(seconds: Double, perSecond: Double) async {
  let interval = 1.0 / max(1, min(perSecond, 10))
  let start = Date()
  let encoder = JSONEncoder()
  let client = CWWiFiClient.shared()
  while Date().timeIntervalSince(start) < seconds {
    let interface = client.interface()
    let sample = RadarSample(
      t: Date().timeIntervalSince(start),
      rssi: interface.map { $0.rssiValue() }.flatMap { $0 == 0 ? nil : $0 },
      noise: interface.map { $0.noiseMeasurement() }.flatMap { $0 == 0 ? nil : $0 },
      txRate: interface.map { $0.transmitRate() }.flatMap { $0 == 0 ? nil : $0 }
    )
    if let data = try? encoder.encode(sample), let line = String(data: data, encoding: .utf8) {
      FileHandle.standardOutput.write(Data((line + "\n").utf8))
    }
    try? await Task.sleep(for: .seconds(interval))
  }
}

/// Runs inside "Wi-Fi Status.app". With `ask`, asks for Location once (the first call shows the macOS
/// prompt); without it (background reads), never prompts and reports "notDetermined" instead. Returns the
/// network name, the access point and, with `includeScan`, the names of nearby networks.
@raycast func wifiNames(includeScan: Bool, ask: Bool) async -> NamesResult {
  let interface = CWWiFiClient.shared().interface()
  // macOS hands out the name only to a process that may use Location, so a name proves the permission.
  // A fresh CLLocationManager reports "notDetermined" until locationd answers, so the status is awaited.
  let authorization: String
  if interface?.ssid() != nil {
    authorization = "authorized"
  } else {
    authorization = ask ? await requestLocationAuthorization() : await settledAuthorization()
  }
  guard authorization == "authorized" else {
    return NamesResult(authorization: authorization, ssid: nil, bssid: nil, networks: nil)
  }
  var networks: [NearbyNetwork]? = nil
  if includeScan, let interface {
    // Nearby access points' addresses pinpoint where you are and nothing here needs them: only your own
    // access point keeps its address (to leave your network out of the channel counts).
    let own = interface.bssid()
    networks = (try? interface.scanForNetworks(withName: nil, includeHidden: true))?.map(nearby)
      .map { n in
        NearbyNetwork(
          ssid: n.ssid, bssid: n.bssid != nil && n.bssid == own ? n.bssid : nil, rssi: n.rssi, noise: n.noise,
          channel: n.channel, band: n.band, channelWidth: n.channelWidth)
      }
      .sorted { $0.rssi > $1.rssi }
  }
  return NamesResult(
    authorization: authorization, ssid: interface?.ssid(), bssid: interface?.bssid(), networks: networks)
}

// MARK: - Helpers

private func snapshot(path: PathInfo) -> WiFiSnapshot {
  guard let interface = CWWiFiClient.shared().interface() else {
    return WiFiSnapshot(
      interfaceName: nil, powerOn: false, associated: false, rssi: nil, noise: nil, txRate: nil, txPower: nil,
      channel: nil,
      band: nil, channelWidth: nil, phyMode: nil, security: nil, countryCode: nil, ssid: nil, bssid: nil,
      expensive: path.expensive, constrained: path.constrained)
  }
  let channel = interface.wlanChannel()
  let rssi = interface.rssiValue()
  // An interface that is on but not joined reports RSSI 0 and no channel.
  let associated = interface.powerOn() && channel != nil && rssi != 0
  return WiFiSnapshot(
    interfaceName: interface.interfaceName,
    powerOn: interface.powerOn(),
    associated: associated,
    rssi: associated ? rssi : nil,
    noise: associated ? interface.noiseMeasurement() : nil,
    txRate: associated ? interface.transmitRate() : nil,
    txPower: associated ? interface.transmitPower() : nil,
    channel: channel?.channelNumber,
    band: channel.flatMap { band($0.channelBand) },
    channelWidth: channel.flatMap { width($0.channelWidth) },
    phyMode: associated ? phyMode(interface.activePHYMode()) : nil,
    security: associated ? security(interface.security()) : nil,
    countryCode: interface.countryCode(),
    ssid: interface.ssid(),
    bssid: interface.bssid(),
    expensive: path.expensive,
    constrained: path.constrained
  )
}

private func nearby(_ network: CWNetwork) -> NearbyNetwork {
  NearbyNetwork(
    ssid: network.ssid,
    bssid: network.bssid,
    rssi: network.rssiValue,
    noise: network.noiseMeasurement,
    channel: network.wlanChannel?.channelNumber ?? 0,
    band: network.wlanChannel.flatMap { band($0.channelBand) },
    channelWidth: network.wlanChannel.flatMap { width($0.channelWidth) }
  )
}

private func band(_ band: CWChannelBand) -> String? {
  switch band.rawValue {
  case 1: "2.4"
  case 2: "5"
  case 3: "6"
  default: nil
  }
}

private func width(_ width: CWChannelWidth) -> Int? {
  switch width.rawValue {
  case 1: 20
  case 2: 40
  case 3: 80
  case 4: 160
  case 5: 320
  default: nil
  }
}

/// Raw values, so newer modes (802.11be = 7) map even when the SDK names them differently.
private func phyMode(_ mode: CWPHYMode) -> String? {
  switch mode.rawValue {
  case 1: "802.11a"
  case 2: "802.11b"
  case 3: "802.11g"
  case 4: "802.11n"
  case 5: "802.11ac"
  case 6: "802.11ax"
  case 7: "802.11be"
  default: nil
  }
}

private func security(_ security: CWSecurity) -> String? {
  switch security {
  case .none: "Open"
  case .WEP, .dynamicWEP: "WEP"
  case .wpaPersonal, .wpaPersonalMixed, .wpaEnterprise, .wpaEnterpriseMixed: "WPA"
  case .wpa2Personal, .wpa2Enterprise: "WPA2"
  case .wpa3Personal, .wpa3Enterprise, .wpa3Transition: "WPA3"
  case .personal, .enterprise: "WPA2/WPA3"
  default: nil
  }
}

private struct PathInfo: Sendable {
  let expensive: Bool
  let constrained: Bool
}

/// The first path update of an NWPathMonitor, or "not expensive" after 0.5 s.
private func currentPath() async -> PathInfo {
  await withCheckedContinuation { continuation in
    let monitor = NWPathMonitor()
    let once = Once()
    monitor.pathUpdateHandler = { path in
      if once.claim() {
        monitor.cancel()
        continuation.resume(returning: PathInfo(expensive: path.isExpensive, constrained: path.isConstrained))
      }
    }
    monitor.start(queue: DispatchQueue(label: "wifi-status.path"))
    DispatchQueue.global().asyncAfter(deadline: .now() + 0.5) {
      if once.claim() {
        monitor.cancel()
        continuation.resume(returning: PathInfo(expensive: false, constrained: false))
      }
    }
  }
}

private final class Once: @unchecked Sendable {
  private var done = false
  private let lock = NSLock()
  func claim() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if done { return false }
    done = true
    return true
  }
}

private func authorizationName(_ status: CLAuthorizationStatus) -> String {
  switch status {
  // When-in-use is enough for network names (and is what an app bundle gets on recent macOS).
  case .authorizedAlways, .authorizedWhenInUse: "authorized"
  case .denied: "denied"
  case .restricted: "restricted"
  default: "notDetermined"
  }
}

/// The Location status once locationd has answered: the delegate is told right after the manager is created.
/// Up to 2 s, then whatever the manager reports.
private func settledAuthorization() async -> String {
  await withCheckedContinuation { continuation in
    DispatchQueue.main.async {
      let waiter = AuthorizationWaiter { continuation.resume(returning: $0) }
      waiter.start()
    }
  }
}

private final class AuthorizationWaiter: NSObject, CLLocationManagerDelegate, @unchecked Sendable {
  private let manager = CLLocationManager()
  private let done: (String) -> Void
  private var finished = false

  init(done: @escaping (String) -> Void) {
    self.done = done
    super.init()
  }

  /// Main thread only. The 2 s fallback below holds the waiter until it has answered.
  func start() {
    manager.delegate = self
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [self] in finish(authorizationName(manager.authorizationStatus)) }
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    let status = authorizationName(manager.authorizationStatus)
    if status != "notDetermined" { finish(status) }
  }

  private func finish(_ status: String) {
    guard !finished else { return }
    finished = true
    manager.delegate = nil
    done(status)
  }
}

/// Waits for the user's answer to the Location prompt (up to 60 s). Starting live updates is what makes
/// macOS show the prompt to an app bundle with a usage description.
private func requestLocationAuthorization() async -> String {
  let manager = CLLocationManager()
  let current = authorizationName(manager.authorizationStatus)
  if current != "notDetermined" { return current }

  return await withTaskGroup(of: String?.self) { group in
    group.addTask {
      do {
        for try await update in CLLocationUpdate.liveUpdates() {
          if #available(macOS 15, *) {
            if update.authorizationDenied || update.authorizationDeniedGlobally { return "denied" }
            if update.authorizationRestricted { return "restricted" }
          }
          let status = authorizationName(CLLocationManager().authorizationStatus)
          if status != "notDetermined" { return status }
          if update.location != nil { return "authorized" }
        }
      } catch {}
      return nil
    }
    group.addTask {
      try? await Task.sleep(for: .seconds(60))
      return nil
    }
    let first = await group.next() ?? nil
    group.cancelAll()
    return first ?? authorizationName(CLLocationManager().authorizationStatus)
  }
}
