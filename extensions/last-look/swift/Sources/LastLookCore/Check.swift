import Foundation
import Vision

public enum Mode: String, Codable, Sendable { case print, screen }

private struct Scan: Sendable {
  var lines: [(text: String, box: CGRect)] = []
  var codes: [(payload: String, box: CGRect)] = []
  var unreadableQR = false
}

private func scan(_ image: CGImage) throws -> Scan {
  let text = VNRecognizeTextRequest()
  text.recognitionLevel = .accurate
  // Correction "fixes" phone numbers and web addresses into something that isn't printed.
  text.usesLanguageCorrection = false
  let codes = VNDetectBarcodesRequest()
  codes.symbologies = [.qr, .microQR]
  try VNImageRequestHandler(cgImage: image).perform([text, codes])

  var result = Scan()
  result.lines = (text.results ?? []).compactMap { o in o.topCandidates(1).first.map { ($0.string, o.boundingBox) } }
  result.codes = (codes.results ?? []).compactMap { o in o.payloadStringValue.map { ($0, o.boundingBox) } }
  result.unreadableQR = hasUnreadableQR(image, readable: result.codes.map(\.box))
  return result
}

/// Checks the files together, as one poster or one carousel. Reads only: nothing is changed or saved.
public func check(paths: [String], mode: Mode) async throws -> Report {
  var files: [[Page]] = []
  for path in paths { files.append(try await loadPages(URL(fileURLWithPath: path))) }
  let pages = files.flatMap { $0 }
  var report = Report()
  func add(_ level: Level, _ title: String, _ detail: String) {
    report.findings.append(Finding(level: level, title: title, detail: detail))
  }

  var scans = [Scan](repeating: Scan(), count: pages.count)
  try await withThrowingTaskGroup(of: (Int, Scan).self) { group in
    // Vision fails outright when many pages are read at once, so keep it to two.
    for (i, page) in pages.enumerated() {
      if i >= 2, let (done, result) = try await group.next() { scans[done] = result }
      let image = page.image
      group.addTask { (i, try scan(image)) }
    }
    for try await (i, result) in group { scans[i] = result }
  }

  var confirm: [Confirm] = []
  var links: [(link: String, isQR: Bool, page: String)] = []
  var dummy = false
  var spelled = false
  var badQR = false
  for (page, scan) in zip(pages, scans) {
    for line in scan.lines.map(\.text) {
      for hit in TextRules.dummyText(line) {
        dummy = true
        add(.stop, "Dummy text: \(hit)", page.label)
      }
      for hit in TextRules.spelledOut(line) {
        spelled = true
        add(.look, "Symbol written as a word: \(hit)", page.label)
      }
      confirm += TextRules.phones(line).map { Confirm(kind: "Phone", value: $0) }
      confirm += TextRules.dates(line).map { Confirm(kind: "Date", value: $0) }
      confirm += TextRules.emails(line).map { Confirm(kind: "Email", value: $0) }
      links += TextRules.links(line).map { ($0, false, page.label) }
    }
    confirm += TextRules.names(scan.lines.map(\.text).joined(separator: "\n")).map { Confirm(kind: "Name", value: $0) }
    for code in scan.codes {
      if code.payload.lowercased().hasPrefix("http") {
        links.append((code.payload, true, page.label))
      } else {
        confirm.append(Confirm(kind: "QR code", value: code.payload))
      }
    }
    if scan.unreadableQR {
      badQR = true
      add(.stop, "A QR code doesn't scan", "\(page.label). It may be covered, blurred or too small.")
    }
  }
  if !dummy { add(.ok, "No dummy text", "") }
  if !spelled { add(.ok, "No symbols written as words", "") }
  if !badQR, scans.contains(where: { !$0.codes.isEmpty }) { add(.ok, "QR code scans", "") }

  confirm += links.map { Confirm(kind: $0.isQR ? "QR link" : "Link", value: $0.link) }
  var seen = Set<Confirm>()
  report.confirm = confirm.filter { seen.insert($0).inserted }

  var results: [String: LinkResult] = [:]
  await withTaskGroup(of: (String, LinkResult).self) { group in
    for link in Set(links.map(\.link)) { group.addTask { (link, await openLink(link)) } }
    for await (link, result) in group { results[link] = result }
  }
  var told = Set<String>()
  for (link, isQR, page) in links where told.insert(link).inserted {
    let what = isQR ? "QR link" : "Link"
    switch results[link] {
    case .fails(let why): add(.stop, "\(what) doesn't open: \(link)", "\(page). Reason: \(why)")
    case .blocked(let why): add(.look, "Open this \(what.lowercased()) yourself: \(link)", "\(page). Reason: \(why)")
    default: add(.ok, "\(what) opens: \(link)", page)
    }
  }

  if mode == .print {
    for (page, scan) in zip(pages, scans) { printChecks(page, scan, add) }
  }

  // Images picked together are a carousel on screen. On paper they can be separate posters.
  let groups = mode == .screen ? [pages] : files
  for group in groups where group.count > 1 {
    let first = group[0].size
    let odd = group.filter { abs($0.size.width - first.width) > 1 || abs($0.size.height - first.height) > 1 }
    if odd.isEmpty {
      add(.ok, "All \(group.count) pages are the same size", "")
    } else {
      add(
        .look, "Pages aren't all the same size", "Different from the first: " + odd.map(\.label).joined(separator: "; ")
      )
    }
  }

  var shown = Set<Finding>()
  report.findings = report.findings.filter { shown.insert($0).inserted }
  let order: [Level] = [.stop, .look, .ok]
  report.findings = order.flatMap { level in report.findings.filter { $0.level == level } }
  return report
}

private func printChecks(_ page: Page, _ scan: Scan, _ add: (Level, String, String) -> Void) {
  let size = "\(Int(page.mm.width.rounded())) × \(Int(page.mm.height.rounded())) mm"
  let basis = page.assumedA4 ? "\(page.label). The file has no print size, so A4 is assumed." : "\(page.label), \(size)"

  let boxes = scan.lines.map(\.box) + scan.codes.map(\.box)
  if !boxes.isEmpty {
    let gaps: [(String, Double)] = [
      ("left", boxes.map(\.minX).min()! * page.mm.width), ("right", (1 - boxes.map(\.maxX).max()!) * page.mm.width),
      ("top", (1 - boxes.map(\.maxY).max()!) * page.mm.height), ("bottom", boxes.map(\.minY).min()! * page.mm.height),
    ]
    let tight = gaps.filter { $0.1 < 9.5 }
    if tight.isEmpty {
      add(.ok, "Text and QR codes are at least 10 mm from every edge", basis)
    } else {
      let list = tight.map { "\(max(0, Int($0.1.rounded()))) mm on the \($0.0)" }.joined(separator: ", ")
      add(.look, "Text or a QR code is close to the edge: \(list)", "\(basis). Aim for 10 mm.")
    }
  }
  if let dpi = page.dpi {
    let value = Int(dpi.rounded())
    dpi < 199.5
      ? add(.look, "May print blurry: \(value) dpi", "\(basis). Aim for 200 or more.")
      : add(.ok, "Sharp enough: \(value) dpi", basis)
  }
}
