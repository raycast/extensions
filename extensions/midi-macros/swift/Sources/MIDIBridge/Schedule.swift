import Foundation

/// One complete MIDI message, as received from TypeScript.
public struct ScheduledMessage: Codable, Equatable, Sendable {
  /// The CoreMIDI unique ID of the destination.
  public let uniqueId: Int32
  public let bytes: [UInt8]
  /// When to send, in milliseconds from the start of the batch.
  public let offsetMs: Double
}

/// What happened to one message. "Sent" means handed to CoreMIDI, not received by gear.
public struct SendResult: Codable, Equatable, Sendable {
  public let isSent: Bool
  public let error: String?

  static let sent = SendResult(isSent: true, error: nil)

  static func failed(_ error: String) -> SendResult {
    SendResult(isSent: false, error: error)
  }
}

/// A packet list is limited to 65,536 bytes, of which its headers take 14.
let maxMessageLength = 65_536 - 14

/// Ten minutes. Keeps a bad offset from leaving the process running indefinitely.
let maxOffsetMs = 600_000.0

/// Says why a message cannot be sent, or returns `nil` if it can.
func rejectionReason(for message: ScheduledMessage, isOnline: (Int32) -> Bool) -> String? {
  if message.bytes.isEmpty {
    return "The message has no bytes"
  }
  if message.bytes.count > maxMessageLength {
    return "The message is longer than \(maxMessageLength) bytes"
  }
  // Also false for NaN.
  if !(0...maxOffsetMs).contains(message.offsetMs) {
    return "The offset must be between 0 and \(Int(maxOffsetMs)) ms"
  }
  if !isOnline(message.uniqueId) {
    return "Destination \(message.uniqueId) is not connected"
  }
  return nil
}

/// Converts between milliseconds and the host time ticks used by CoreMIDI timestamps.
struct HostClock {
  let nanosecondsPerTick: Double

  static let system: HostClock = {
    var timebase = mach_timebase_info_data_t()
    mach_timebase_info(&timebase)
    return HostClock(nanosecondsPerTick: Double(timebase.numer) / Double(timebase.denom))
  }()

  func ticks(fromMilliseconds milliseconds: Double) -> UInt64 {
    UInt64((milliseconds * 1_000_000 / nanosecondsPerTick).rounded())
  }

  func milliseconds(fromTicks ticks: UInt64) -> Double {
    Double(ticks) * nanosecondsPerTick / 1_000_000
  }
}
