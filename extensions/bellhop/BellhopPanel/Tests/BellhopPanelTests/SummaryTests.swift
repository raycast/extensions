import Foundation
import Testing

@testable import BellhopPanel

/// The TypeScript producer sends only display fields. Keep these examples
/// synthetic, and vary one field at a time so boundary failures are attributable.
private func frame(_ overrides: [String: Any] = [:]) throws -> Data {
  let defaults: [String: Any] = ["title": "Sample", "rows": []]
  return try JSONSerialization.data(withJSONObject: defaults.merging(overrides) { _, new in new })
}

@Test func automaticDwellAdaptsToContent() throws {
  let empty = try #require(Summary.decode(frame()))
  #expect(empty.lifetime == 1.8)
  let rows = [["name": "Mail", "count": 1] as [String: Any]]
  let detail = try #require(Summary.decode(frame(["rows": rows])))
  #expect(detail.lifetime == 3.05)
  for kind in ["peek", "activity", "replay"] {
    let reading = try #require(Summary.decode(frame(["kind": kind])))
    #expect(reading.lifetime == 6.2)
  }
}

@Test func warningsStayReadableIndependentOfDuration() throws {
  for (duration, seconds) in [("quick", 2.2), ("automatic", 1.8), ("extended", 9.0)] {
    let card = try #require(Summary.decode(frame(["duration": duration])))
    #expect(card.lifetime == seconds)
    let warning = try #require(
      Summary.decode(frame(["duration": duration, "warning": "Partial refresh"])))
    #expect(warning.lifetime == 6)
  }
}

@Test func validationRejectsOversizedOrInvalidInputs() throws {
  let row: [String: Any] = ["name": "Calendar", "count": 12]
  let series: [String: Any] = ["points": [1, 0, 3], "first": "Mon", "last": "Wed", "peak": "3"]
  let valid = try frame(["rows": Array(repeating: row, count: 8), "series": series])
  #expect(Summary.decode(valid)?.rows.count == 8)
  let bad: [[String: Any]] = [
    ["placement": "other"], ["appearance": "bright"], ["kind": "unsupported"], ["duration": "slow"],
    ["title": ""], ["title": String(repeating: "x", count: 121)],
    ["subtitle": String(repeating: "y", count: 161)],
    ["warning": String(repeating: "z", count: 321)], ["rows": Array(repeating: row, count: 9)],
    ["rows": [["name": "", "count": 0]]], ["rows": [["name": "Mail", "count": -1]]],
    ["rows": [["name": "Mail", "count": 2, "identifier": String(repeating: "x", count: 257)]]],
    ["rows": [["name": "Mail", "count": 2, "detail": String(repeating: "d", count: 41)]]],
  ]
  for value in bad {
    let bytes = try frame(value)
    #expect(Summary.decode(bytes) == nil)
  }
  for points in [[], [0, -1], Array(repeating: 1, count: 31)] {
    var malformed = series
    malformed["points"] = points
    let bytes = try frame(["series": malformed])
    #expect(Summary.decode(bytes) == nil)
  }
  #expect(Summary.decode(Data(repeating: 32, count: 65537)) == nil)
  #expect(Summary.decode(Data("{".utf8)) == nil)
}

@Test func placementRespectsDockAndNegativeDisplayOrigins() {
  let screen = CGRect(x: -1920, y: 32, width: 1920, height: 1024)
  let small = CGSize(width: 308, height: 64)
  let large = CGSize(width: 308, height: 315)
  let positions: [Summary.Placement] = [.top, .bottom, .topRight, .bottomRight]
  for position in positions {
    let a = position.frame(in: screen, size: small)
    let b = position.frame(in: screen, size: large)
    #expect(screen.contains(a))
    #expect(screen.contains(b))
    if position == .top || position == .topRight {
      #expect(a.maxY == b.maxY)
      #expect(a.maxY == screen.maxY - 20)
    } else {
      #expect(a.minY == b.minY)
      #expect(a.minY == screen.minY + 28)
    }
    if position == .topRight || position == .bottomRight {
      #expect(a.maxX == screen.maxX - 20)
    } else {
      #expect(a.midX == screen.midX)
    }
    let exact = CGRect(origin: .zero, size: small)
    #expect(position.frame(in: exact, size: small) == exact)
  }
}
