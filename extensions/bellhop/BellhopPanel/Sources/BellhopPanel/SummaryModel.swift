import Foundation

/// Presentation data, never notification payloads. The process lives for one result.
struct Summary: Decodable, Sendable {
  /// Controls the header mark and how long read-only cards stay visible.
  enum Kind: String, Decodable { case cleared, pending, peek, replay, activity, sample }
  /// Coordinates refer to the active screen’s visible frame, excluding the Dock.
  enum Placement: String, Decodable { case bottom, top, topRight, bottomRight }
  /// Follow system contrast unless the user explicitly chose a light or dark card.
  enum Appearance: String, Decodable { case dark, light, system }
  /// Warnings take precedence over the ordinary dismissal policy.
  enum Duration: String, Decodable { case quick, automatic, extended }
  /// The identifier resolves an icon locally. A missing identifier denotes overflow.
  struct Row: Decodable, Sendable {
    let identifier: String?
    let name: String
    let count: Int
    let kept: Bool?
    let detail: String?
  }
  /// Chronological, nonnegative daily counts with labels supplied by the host.
  struct Series: Decodable, Sendable {
    let points: [Int]
    let first: String
    let last: String
    let peak: String
  }
  let title: String
  let subtitle: String?
  let rows: [Row]
  let warning: String?
  let kind: Kind?
  let placement: Placement?
  let appearance: Appearance?
  let duration: Duration?
  let series: Series?

  /// Accept one bounded JSON frame. Corrupt input must not display a misleading result.
  static func decode(_ data: Data) -> Summary? {
    guard data.count <= 65536,
      let summary = try? JSONDecoder().decode(Summary.self, from: data),
      summary.valid
    else { return nil }
    return summary
  }

  private var valid: Bool {
    guard !title.isEmpty, title.count <= 120, (subtitle?.count ?? 0) <= 160,
      (warning?.count ?? 0) <= 320, rows.count <= 8,
      rows.allSatisfy({
        !$0.name.isEmpty && $0.name.count <= 120 && $0.count >= 0
          && ($0.identifier?.count ?? 0) <= 256 && ($0.detail?.count ?? 0) <= 40
      })
    else { return false }
    guard let series else { return true }
    return (1...30).contains(series.points.count) && series.points.allSatisfy { $0 >= 0 }
      && series.first.count <= 32 && series.last.count <= 32 && series.peak.count <= 48
  }

  /// Use a longer dwell for charts and previews, which have more detail to read.
  var lifetime: TimeInterval {
    if warning != nil { return 6 }
    switch duration {
    case .quick: return 2.2
    case .extended: return 9
    default:
      if kind == .activity || kind == .peek || kind == .replay { return 6.2 }
      return rows.isEmpty ? 1.8 : 2.8 + Double(rows.count) * 0.25
    }
  }
}

extension Summary.Placement {
  /// Position in display coordinates, including screens to the left of the primary display.
  /// Keep the chosen edge fixed when a progress row expands into a detailed result.
  func frame(in screen: CGRect, size: CGSize) -> CGRect {
    let right = self == .topRight || self == .bottomRight
    let top = self == .topRight || self == .top
    let x = right ? screen.maxX - size.width - 20 : (screen.midX - size.width / 2).rounded()
    let y = top ? screen.maxY - size.height - 20 : screen.minY + 28
    let left = max(screen.minX, min(x, screen.maxX - size.width))
    let bottom = max(screen.minY, min(y, screen.maxY - size.height))
    return CGRect(origin: CGPoint(x: left, y: bottom), size: size)
  }
}
