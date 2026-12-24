public enum Level: String, Codable, Sendable { case stop, look, ok }

public struct Finding: Codable, Sendable, Hashable {
  public let level: Level
  public let title: String
  public let detail: String
}

/// Something only a person can confirm. Shown, never saved.
public struct Confirm: Codable, Sendable, Hashable {
  public let kind: String
  public let value: String
}

public struct Report: Codable, Sendable {
  public var findings: [Finding] = []
  public var confirm: [Confirm] = []
}
