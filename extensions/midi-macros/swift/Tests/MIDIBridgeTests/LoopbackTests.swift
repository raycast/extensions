import CoreMIDI
import Foundation
import Testing

@testable import MIDIBridge

/// Sends real MIDI, so it only runs when `MIDI_LOOPBACK_BUS` names a free IAC bus:
///
///     MIDI_LOOPBACK_BUS="IAC Driver Bus 5" swift test --filter LoopbackTests
///
/// Pick a bus nothing else listens to: a DAW may forward it to hardware.
private let loopbackBus = ProcessInfo.processInfo.environment["MIDI_LOOPBACK_BUS"]

/// Allowed difference between a requested and a measured gap. An idle Mac stays within
/// about 0.1 ms, so this leaves room for a busy one, while still being far below the
/// tens of milliseconds that gear needs between messages.
private let gapToleranceMs = 2.0

@Suite(.serialized, .enabled(if: loopbackBus != nil, "Set MIDI_LOOPBACK_BUS to a free IAC bus"))
struct LoopbackTests {
  @Test func deliversExactBytesInOrderWithTheRequestedGaps() async throws {
    let bus = try LoopbackBus(named: try #require(loopbackBus))
    let listener = try Listener(source: bus.source)
    defer { listener.stop() }
    // Only Program Changes, an undefined CC and non-commercial SysEx: nothing that can hang.
    let messages: [(bytes: [UInt8], offsetMs: Double)] = [
      ([0xC2, 0x29], 0),
      ([0xBF, 0x77, 0x01], 0),
      ([0xF0, 0x7D, 0x01, 0x02, 0x03, 0xF7], 20),
      ([0xCF, 0x7F], 70),
      ([0xBF, 0x77, 0x00], 220),
    ]

    let results = try await sendMessages(
      messages.map {
        ScheduledMessage(uniqueId: bus.destinationId, bytes: $0.bytes, offsetMs: $0.offsetMs)
      })
    let received = await listener.messages(expecting: messages.count)

    #expect(results == messages.map { _ in .sent })
    try #require(received.map(\.bytes) == messages.map(\.bytes))
    for index in 1..<messages.count {
      let requested = messages[index].offsetMs - messages[index - 1].offsetMs
      let measured = received[index].arrivedMs - received[index - 1].arrivedMs
      let deviation = String(format: "%+.3f", measured - requested)
      print("gap \(index): requested \(requested) ms, off by \(deviation) ms")
      #expect(abs(measured - requested) <= gapToleranceMs)
    }
  }

  @Test func skipsAMissingDestinationWithoutRedirectingOrShiftingTheRest() async throws {
    let bus = try LoopbackBus(named: try #require(loopbackBus))
    let listener = try Listener(source: bus.source)
    defer { listener.stop() }
    let known = Set(allDestinations().map(\.uniqueId))
    let missing = try #require((1...Int32.max).first { !known.contains($0) })

    let results = try await sendMessages([
      ScheduledMessage(uniqueId: bus.destinationId, bytes: [0xC2, 0x01], offsetMs: 0),
      ScheduledMessage(uniqueId: missing, bytes: [0xC2, 0x02], offsetMs: 10),
      ScheduledMessage(uniqueId: bus.destinationId, bytes: [0xC2, 0x03], offsetMs: 30),
    ])
    let received = await listener.messages(expecting: 2)

    #expect(results == [.sent, .failed("Destination \(missing) is not connected"), .sent])
    try #require(received.map(\.bytes) == [[0xC2, 0x01], [0xC2, 0x03]])
    #expect(abs(received[1].arrivedMs - received[0].arrivedMs - 30) <= gapToleranceMs)
  }
}

/// Both ends of one IAC bus, found by exact name. Refuses anything that is not IAC, so a
/// mistyped name can never reach hardware.
private struct LoopbackBus {
  let destinationId: Int32
  let source: MIDIEndpointRef

  init(named name: String) throws {
    let destinations = (0..<MIDIGetNumberOfDestinations()).map { MIDIGetDestination($0) }
    let sources = (0..<MIDIGetNumberOfSources()).map { MIDIGetSource($0) }
    func isBus(_ endpoint: MIDIEndpointRef) -> Bool {
      stringProperty(kMIDIPropertyDisplayName, of: endpoint) == name
        && stringProperty(kMIDIPropertyDriverOwner, of: endpoint) == "com.apple.AppleMIDIIACDriver"
    }
    let matchingDestinations = destinations.filter(isBus)
    let matchingSources = sources.filter(isBus)
    try #require(matchingDestinations.count == 1, "Expected one IAC destination named \(name)")
    try #require(matchingSources.count == 1, "Expected one IAC source named \(name)")

    destinationId = try #require(integerProperty(kMIDIPropertyUniqueID, of: matchingDestinations[0]))
    source = matchingSources[0]
  }
}

/// Records each message arriving from a source, with the time it arrived.
private final class Listener: @unchecked Sendable {
  struct Message {
    let bytes: [UInt8]
    let arrivedMs: Double
  }

  private let lock = NSLock()
  private var received: [Message] = []
  private var client = MIDIClientRef()

  init(source: MIDIEndpointRef) throws {
    var port = MIDIPortRef()
    try #require(MIDIClientCreateWithBlock("Loopback test" as CFString, &client, nil) == noErr)
    let status = MIDIInputPortCreateWithBlock(client, "Input" as CFString, &port) {
      [weak self] packets, _ in
      let arrivedMs = HostClock.system.milliseconds(fromTicks: mach_absolute_time())
      let messages = packets.unsafeSequence().flatMap { splitMessages(Array($0.bytes())) }
      self?.record(messages.map { Message(bytes: $0, arrivedMs: arrivedMs) })
    }
    try #require(status == noErr)
    try #require(MIDIPortConnectSource(port, source, nil) == noErr)
  }

  func stop() {
    MIDIClientDispose(client)
  }

  /// Waits for `count` messages, then a little longer so that any extra ones are noticed.
  func messages(expecting count: Int) async -> [Message] {
    for _ in 0..<100 where snapshot().count < count {
      try? await Task.sleep(for: .milliseconds(10))
    }
    try? await Task.sleep(for: .milliseconds(100))
    return snapshot()
  }

  private func record(_ messages: [Message]) {
    lock.withLock { received += messages }
  }

  private func snapshot() -> [Message] {
    lock.withLock { received }
  }
}

/// CoreMIDI may join messages sent at the same time into one packet. Splits them again.
private func splitMessages(_ bytes: [UInt8]) -> [[UInt8]] {
  bytes.reduce(into: []) { messages, byte in
    let startsMessage = byte >= 0x80 && byte != 0xF7
    if startsMessage || messages.isEmpty {
      messages.append([byte])
    } else {
      messages[messages.count - 1].append(byte)
    }
  }
}
