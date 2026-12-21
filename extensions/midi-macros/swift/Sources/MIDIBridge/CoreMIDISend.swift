import CoreMIDI
import Foundation

/// How long to stay alive after the last message is due, so CoreMIDI can deliver it
/// before this process and its MIDI client go away.
private let deliveryGraceMs = 20.0

private struct MIDISetupError: LocalizedError {
  let status: OSStatus
  var errorDescription: String? { "CoreMIDI could not open an output port (error \(status))" }
}

/// Schedules every message with CoreMIDI, then waits until the last one is out.
///
/// Returns one result per message, in order. A message whose destination is not online
/// fails on its own: it is never redirected, and the timing of the others does not change.
public func sendMessages(_ messages: [ScheduledMessage]) async throws -> [SendResult] {
  let endpoints = onlineDestinationEndpoints()
  let rejections = messages.map { message in
    rejectionReason(for: message, isOnline: { endpoints[$0] != nil })
  }
  guard rejections.contains(nil) else {
    return rejections.map { .failed($0 ?? "") }
  }

  var client = MIDIClientRef()
  try checkSetup(MIDIClientCreateWithBlock("MIDI Macros" as CFString, &client, nil))
  defer { MIDIClientDispose(client) }
  var port = MIDIPortRef()
  try checkSetup(MIDIOutputPortCreate(client, "Output" as CFString, &port))

  let start = mach_absolute_time()
  let results = zip(messages, rejections).map { message, rejection -> SendResult in
    if let rejection { return .failed(rejection) }
    guard let endpoint = endpoints[message.uniqueId] else {
      return .failed("Destination \(message.uniqueId) is not connected")
    }
    let timestamp = start + HostClock.system.ticks(fromMilliseconds: message.offsetMs)
    let status = schedule(message.bytes, at: timestamp, to: endpoint, from: port)
    return status == noErr ? .sent : .failed("CoreMIDI could not send (error \(status))")
  }

  let lastOffsetMs = zip(messages, results).filter(\.1.isSent).map(\.0.offsetMs).max()
  if let lastOffsetMs {
    let elapsedMs = HostClock.system.milliseconds(fromTicks: mach_absolute_time() - start)
    try await Task.sleep(for: .milliseconds(lastOffsetMs + deliveryGraceMs - elapsedMs))
  }
  return results
}

private func schedule(
  _ bytes: [UInt8], at timestamp: MIDITimeStamp, to endpoint: MIDIEndpointRef,
  from port: MIDIPortRef
) -> OSStatus {
  // `MIDIPacketList` already includes one packet with room for 256 bytes.
  let size = MemoryLayout<MIDIPacketList>.size + bytes.count
  let buffer = UnsafeMutableRawPointer.allocate(
    byteCount: size, alignment: MemoryLayout<MIDIPacketList>.alignment)
  defer { buffer.deallocate() }

  let packets = buffer.bindMemory(to: MIDIPacketList.self, capacity: 1)
  let packet = MIDIPacketListInit(packets)
  _ = MIDIPacketListAdd(packets, size, packet, timestamp, bytes.count, bytes)
  return MIDISend(port, endpoint, packets)
}

private func checkSetup(_ status: OSStatus) throws {
  guard status == noErr else { throw MIDISetupError(status: status) }
}
