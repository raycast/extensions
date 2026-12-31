/// A MIDI output port, as reported to TypeScript.
public struct Destination: Codable, Equatable, Sendable {
  public let uniqueId: Int32
  public let displayName: String
  public let isOnline: Bool
}

/// The CoreMIDI properties read from one destination endpoint.
struct Endpoint: Equatable {
  let uniqueId: Int32
  let displayName: String
  let isOffline: Bool
}

/// Combines the endpoints that can be sent to now (`active`) with those CoreMIDI
/// remembers from its devices (`known`), which include unplugged gear.
///
/// Active endpoints come first, and only they can be online.
func mergeDestinations(active: [Endpoint], known: [Endpoint]) -> [Destination] {
  let activeIds = Set(active.map(\.uniqueId))
  let inactive = known.filter { !activeIds.contains($0.uniqueId) }

  return active.map { Destination($0, isOnline: !$0.isOffline) }
    + inactive.map { Destination($0, isOnline: false) }
}

extension Destination {
  fileprivate init(_ endpoint: Endpoint, isOnline: Bool) {
    self.init(uniqueId: endpoint.uniqueId, displayName: endpoint.displayName, isOnline: isOnline)
  }
}
