import AppKit
import SwiftUI

/// A system-colored popover. Each state uses the same type scale, leading
/// gutter and trailing column so a progress update doesn't move the labels.
struct SummaryCard: View {
  let summary: Summary
  var animate = false
  var preview = false

  @ViewBuilder
  var body: some View {
    switch summary.appearance ?? .system {
    case .dark: contents.environment(\.colorScheme, .dark)
    case .light: contents.environment(\.colorScheme, .light)
    case .system: contents
    }
  }

  private var contents: some View {
    CardContent(summary: summary, animate: animate, preview: preview)
  }
}

/// Display a meaningful system symbol while refreshing or warning. The
/// brand mark identifies completed clears without adding a second title.
private struct CardContent: View {
  let summary: Summary
  let animate: Bool
  let preview: Bool
  @State private var spinning = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.colorSchemeContrast) private var contrast
  @Environment(\.colorScheme) private var scheme

  private var symbol: String {
    if summary.warning != nil { return "exclamationmark.triangle.fill" }
    switch summary.kind {
    case .pending: return "arrow.triangle.2.circlepath"
    case .peek: return "bell.badge"
    case .activity: return "chart.bar.xaxis"
    case .replay: return "clock.arrow.circlepath"
    default: return "checkmark.circle.fill"
    }
  }

  @ViewBuilder private var headerIcon: some View {
    if summary.warning == nil
      && (summary.kind == nil || summary.kind == .sample || summary.kind == .cleared),
      let artwork = Self.artwork
    {
      Image(nsImage: artwork).resizable().interpolation(.high).scaledToFit()
    } else {
      Image(systemName: symbol)
        .font(.system(size: 23, weight: .medium))
        .foregroundStyle(summary.warning != nil ? Color.orange : Color.accentColor)
        .rotationEffect(.degrees(spinning ? 360 : 0))
    }
  }

  /// Raycast places the executable one directory below the assets root.
  /// Coverage builds use a temporary location and a system symbol fallback.
  private static let artwork: NSImage? = {
    let file = URL(fileURLWithPath: CommandLine.arguments[0])
    guard file.deletingLastPathComponent().lastPathComponent == "compiled_raycast_swift" else {
      return nil
    }
    return NSImage(
      contentsOf: file.deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("bellhop.png"))
  }()

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 17, style: .continuous)
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 11) {
        headerIcon.frame(width: 32, height: 32).accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: summary.title).font(.system(size: 14, weight: .semibold))
            .lineLimit(2).fixedSize(horizontal: false, vertical: true)
          if let subtitle = summary.subtitle {
            Text(verbatim: subtitle).font(.system(size: 12)).foregroundStyle(.secondary)
              .lineLimit(2).fixedSize(horizontal: false, vertical: true)
          }
        }
        Spacer(minLength: 0)
      }.frame(minHeight: 34).padding(.horizontal, 6).padding(.vertical, 5).accessibilityElement(
        children: .combine)
      if let series = summary.series {
        ActivityGraph(series: series).padding(.horizontal, 7).padding(.vertical, 8)
      }
      if !summary.rows.isEmpty {
        VStack(spacing: 0) {
          ForEach(summary.rows.indices, id: \.self) { index in
            if index > 0 { Divider().padding(.leading, 40) }
            AppRow(row: summary.rows[index])
          }
        }
        .padding(.vertical, 2)
        .background(
          Color.primary.opacity(scheme == .dark ? 0.065 : 0.047),
          in: RoundedRectangle(cornerRadius: 10, style: .continuous)
        )
        .padding(.top, 6)
      }
      if let warning = summary.warning {
        Text(verbatim: warning).font(.system(size: 12)).foregroundStyle(.primary)
          .fixedSize(horizontal: false, vertical: true).padding(7)
      }
    }
    .padding(10)
    .frame(width: 308)
    .background {
      if preview {
        (scheme == .dark ? Color(white: 0.15) : Color(white: 0.985))
      } else {
        Rectangle().fill(.regularMaterial)
      }
    }
    .clipShape(shape)
    .overlay(
      shape.strokeBorder(
        Color.primary.opacity(contrast == .increased ? 0.38 : 0.14), lineWidth: 0.75)
    )
    .onAppear {
      if summary.kind == .pending && animate && !reduceMotion {
        withAnimation(.linear(duration: 1.25).repeatForever(autoreverses: false)) {
          spinning = true
        }
      }
    }
  }
}

/// Left-align names even for unknown sources and reserve the trailing
/// space for the complete count. A bell means "present, count unknown".
private struct AppRow: View {
  let row: Summary.Row
  var body: some View {
    HStack(spacing: 8) {
      icon.frame(width: 22, height: 22).accessibilityHidden(true)
      Text(verbatim: row.name).font(.system(size: 13, weight: .medium)).lineLimit(1)
      if row.kept == true {
        Image(systemName: "lock.fill").font(.system(size: 10)).foregroundStyle(.secondary)
          .accessibilityLabel("Protected")
      }
      Spacer(minLength: 4)
      if let detail = row.detail {
        Text(verbatim: detail).font(.caption).foregroundStyle(.secondary).lineLimit(1).fixedSize()
      }
      if row.count > 0 {
        Text(row.count.formatted()).font(.system(size: 13, weight: .medium)).monospacedDigit()
          .frame(minWidth: 22, alignment: .trailing).fixedSize()
      } else {
        Image(systemName: "bell.badge").font(.system(size: 12)).foregroundStyle(.secondary)
          .accessibilityLabel("Count unavailable")
      }
    }
    .padding(.leading, 10).padding(.trailing, 13).frame(height: 32)
    .accessibilityElement(children: .combine)
  }

  @ViewBuilder private var icon: some View {
    if let id = row.identifier, !id.isEmpty,
      let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id)
    {
      Image(nsImage: NSWorkspace.shared.icon(forFile: url.path)).resizable().interpolation(.high)
        .scaledToFit()
    } else {
      Image(systemName: row.identifier == nil ? "ellipsis" : "app.dashed").foregroundStyle(
        .secondary)
    }
  }
}

/// A zero day has a short baseline marker. The maximum uses the system
/// accent color, with one shared linear scale across all recorded days.
private struct ActivityGraph: View {
  let series: Summary.Series
  var body: some View {
    let peak = max(series.points.max() ?? 0, 1)
    VStack(spacing: 5) {
      HStack(alignment: .bottom, spacing: series.points.count > 10 ? 3 : 7) {
        ForEach(series.points.indices, id: \.self) { i in
          let value = series.points[i]
          RoundedRectangle(cornerRadius: 3, style: .continuous)
            .fill(
              value == 0
                ? Color.secondary.opacity(0.25)
                : Color.accentColor.opacity(value == peak ? 1 : 0.55)
            )
            .frame(height: max(2, CGFloat(value) / CGFloat(peak) * 52))
        }
      }.frame(height: 52, alignment: .bottom)
      HStack {
        Text(verbatim: series.first)
        Spacer()
        Text(verbatim: series.peak)
        Spacer()
        Text(verbatim: series.last)
      }.font(.caption).foregroundStyle(.secondary)
    }
  }
}
