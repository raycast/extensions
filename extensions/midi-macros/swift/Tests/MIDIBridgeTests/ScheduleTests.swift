import Foundation
import Testing

@testable import MIDIBridge

@Suite struct HostClockTests {
  /// Apple silicon counts at 24 MHz: one tick is 125/3 ns.
  private let appleSilicon = HostClock(nanosecondsPerTick: 125.0 / 3.0)
  /// Intel Macs count in nanoseconds.
  private let intel = HostClock(nanosecondsPerTick: 1)

  @Test func convertsMillisecondsToTicks() {
    #expect(appleSilicon.ticks(fromMilliseconds: 1) == 24_000)
    #expect(intel.ticks(fromMilliseconds: 1) == 1_000_000)
  }

  @Test func convertsZeroToZero() {
    #expect(appleSilicon.ticks(fromMilliseconds: 0) == 0)
  }

  @Test func keepsFractionsOfAMillisecond() {
    #expect(appleSilicon.ticks(fromMilliseconds: 0.5) == 12_000)
  }

  @Test func convertsTicksToMilliseconds() {
    #expect(abs(appleSilicon.milliseconds(fromTicks: 24_000) - 1) < 1e-9)
  }
}

@Suite struct RejectionTests {
  private let online: Set<Int32> = [-961_784_103]

  private func rejection(
    uniqueId: Int32 = -961_784_103, bytes: [UInt8] = [0xC0, 0x05], offsetMs: Double = 0
  ) -> String? {
    rejectionReason(
      for: ScheduledMessage(uniqueId: uniqueId, bytes: bytes, offsetMs: offsetMs),
      isOnline: online.contains)
  }

  @Test func acceptsAMessageForAnOnlineDestination() {
    #expect(rejection() == nil)
  }

  @Test func rejectsADestinationThatIsNotOnline() {
    #expect(rejection(uniqueId: 7) == "Destination 7 is not connected")
  }

  @Test func rejectsAnEmptyMessage() {
    #expect(rejection(bytes: []) == "The message has no bytes")
  }

  @Test func rejectsAMessageTooLongForOnePacketList() {
    #expect(rejection(bytes: Array(repeating: 0, count: maxMessageLength)) == nil)
    #expect(
      rejection(bytes: Array(repeating: 0, count: maxMessageLength + 1))
        == "The message is longer than \(maxMessageLength) bytes")
  }

  @Test(arguments: [-1, .nan, .infinity, maxOffsetMs + 1])
  func rejectsAnUnusableOffset(offsetMs: Double) {
    #expect(
      rejection(offsetMs: offsetMs) == "The offset must be between 0 and \(Int(maxOffsetMs)) ms")
  }
}

@Suite struct SendCodingTests {
  @Test func decodesTheFieldNamesTypeScriptSends() throws {
    let json = Data(#"[{"uniqueId":-5,"bytes":[194,41],"offsetMs":12.5}]"#.utf8)

    let messages = try JSONDecoder().decode([ScheduledMessage].self, from: json)

    #expect(messages == [ScheduledMessage(uniqueId: -5, bytes: [0xC2, 0x29], offsetMs: 12.5)])
  }

  @Test func encodesTheFieldNamesTypeScriptExpects() throws {
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys

    let json = String(
      decoding: try encoder.encode([SendResult.sent, .failed("Not connected")]), as: UTF8.self)

    #expect(json == #"[{"isSent":true},{"error":"Not connected","isSent":false}]"#)
  }
}

@Suite struct MissingDestinationTests {
  @Test func returnsOneFailurePerMessageAndSendsNothing() async throws {
    let known = Set(allDestinations().map(\.uniqueId))
    let missing = try #require((1...Int32.max).first { !known.contains($0) })
    let message = ScheduledMessage(uniqueId: missing, bytes: [0xC2, 0x29], offsetMs: 0)

    let results = try await sendMessages([message, message])

    let failure = SendResult.failed("Destination \(missing) is not connected")
    #expect(results == [failure, failure])
  }
}
