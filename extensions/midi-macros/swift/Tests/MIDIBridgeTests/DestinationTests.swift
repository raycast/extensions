import Foundation
import Testing

@testable import MIDIBridge

@Suite struct DestinationTests {
  private let synth = Endpoint(uniqueId: 10, displayName: "Synth", isOffline: false)
  private let pedal = Endpoint(uniqueId: -961_784_103, displayName: "Pedal", isOffline: false)

  @Test func keepsNegativeUniqueIds() {
    let result = mergeDestinations(active: [pedal], known: [])

    #expect(result == [Destination(uniqueId: -961_784_103, displayName: "Pedal", isOnline: true)])
  }

  @Test func listsAnEndpointOnceWhenItIsBothActiveAndKnown() {
    let result = mergeDestinations(active: [synth], known: [synth])

    #expect(result == [Destination(uniqueId: 10, displayName: "Synth", isOnline: true)])
  }

  @Test func reportsKnownButInactiveEndpointsAsOffline() {
    let unplugged = Endpoint(uniqueId: 20, displayName: "Unplugged", isOffline: true)

    let result = mergeDestinations(active: [synth], known: [unplugged, synth])

    #expect(
      result == [
        Destination(uniqueId: 10, displayName: "Synth", isOnline: true),
        Destination(uniqueId: 20, displayName: "Unplugged", isOnline: false),
      ])
  }

  @Test func reportsAnActiveEndpointFlaggedOfflineAsOffline() {
    let flagged = Endpoint(uniqueId: 30, displayName: "Flagged", isOffline: true)

    let result = mergeDestinations(active: [flagged], known: [])

    #expect(result == [Destination(uniqueId: 30, displayName: "Flagged", isOnline: false)])
  }

  @Test func keepsSeparateEndpointsThatShareAName() {
    let first = Endpoint(uniqueId: 1, displayName: "Port 2", isOffline: false)
    let second = Endpoint(uniqueId: 2, displayName: "Port 2", isOffline: false)

    let result = mergeDestinations(active: [first, second], known: [])

    #expect(result.map(\.uniqueId) == [1, 2])
  }

  @Test func encodesTheFieldNamesTypeScriptExpects() throws {
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys
    let destination = Destination(uniqueId: -5, displayName: "Pedal", isOnline: true)

    let json = String(decoding: try encoder.encode(destination), as: UTF8.self)

    #expect(json == #"{"displayName":"Pedal","isOnline":true,"uniqueId":-5}"#)
  }
}
