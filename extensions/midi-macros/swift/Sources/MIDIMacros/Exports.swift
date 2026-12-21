import Foundation
import MIDIBridge
import RaycastSwiftMacros

@raycast func listDestinations() throws -> [Destination] {
  allDestinations()
}

@raycast func send(messages: [ScheduledMessage]) async throws -> [SendResult] {
  try await sendMessages(messages)
}
