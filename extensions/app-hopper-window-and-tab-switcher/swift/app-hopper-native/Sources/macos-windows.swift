import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

@_silgen_name("CGSMainConnectionID")
func CGSMainConnectionID() -> Int32

@_silgen_name("CGSCopyManagedDisplaySpaces")
func CGSCopyManagedDisplaySpaces(_ cid: Int32) -> CFArray?

@_silgen_name("CGSCopyWindowsWithOptionsAndTags")
func CGSCopyWindowsWithOptionsAndTags(
  _ cid: Int32,
  _ owner: Int32,
  _ spaces: CFArray,
  _ options: UInt32,
  _ setTags: UnsafeMutablePointer<UInt64>,
  _ clearTags: UnsafeMutablePointer<UInt64>
) -> CFArray?

enum MacOSWindowsHelper {
  struct WindowFrame: Encodable {
    let x: Double
    let y: Double
    let w: Double
    let h: Double
  }

  struct NativeWindowOutput: Encodable {
    let id: Int
    let pid: Int32
    let app: String
    let title: String
    let space: Int
    let frame: WindowFrame
    let subrole: String?
    let documentUrl: String?
    let bundlePath: String?
    let localizedName: String?
    let hasAxReference: Bool
    let frontOrder: Int
    let isMinimized: Bool?
    let isHidden: Bool?

    enum CodingKeys: String, CodingKey {
      case id
      case pid
      case app
      case title
      case space
      case frame
      case subrole
      case documentUrl
      case bundlePath
      case localizedName
      case hasAxReference = "has-ax-reference"
      case frontOrder
      case isMinimized
      case isHidden
    }
  }

  struct CGWindowCandidate {
    let wid: CGWindowID
    let pid: Int32
    let app: String
    let cgTitle: String
    let space: Int
    let frame: WindowFrame
    let frontOrder: Int
  }

  struct AXWindowMetadata {
    let title: String
    let subrole: String
    let documentUrl: String
    let isMinimized: Bool
  }

  struct AppMetadata {
    let bundlePath: String?
    let localizedName: String?
    let isHidden: Bool
    let isRegular: Bool
    let isProhibited: Bool
  }

  struct RunningApplicationOutput: Encodable {
    let pid: Int32
    let bundlePath: String?
    let localizedName: String
    let isHidden: Bool
    let launchTimeMs: Int64?
  }

  struct DesktopSnapshotOutput: Encodable {
    let windows: [NativeWindowOutput]
    let applications: [RunningApplicationOutput]
  }

  struct AXFallbackWindowOutput: Encodable {
    let pid: Int32
    let index: Int
    let subrole: String
    let title: String
    let isMinimized: Bool?
    let isHidden: Bool?
    let isAmbiguous: Bool
  }

  enum NullableAXWindows: Encodable {
    case windows([AXFallbackWindowOutput])
    case failed

    func encode(to encoder: Encoder) throws {
      var container = encoder.singleValueContainer()
      switch self {
      case .windows(let list): try container.encode(list)
      case .failed: try container.encodeNil()
      }
    }
  }

  static func copyAttr(_ element: AXUIElement, _ attribute: String) -> Any? {
    var value: CFTypeRef?
    let error = AXUIElementCopyAttributeValue(element, attribute as CFString, &value)
    return error == .success ? value : nil
  }

  static func stringAttr(_ element: AXUIElement, _ attribute: String) -> String {
    if let str = copyAttr(element, attribute) as? String {
      return str
    }
    return ""
  }

  static func boolAttr(_ element: AXUIElement, _ attribute: String) -> Bool {
    guard let raw = copyAttr(element, attribute) else { return false }
    if let flag = raw as? Bool {
      return flag
    }
    if let num = raw as? NSNumber {
      return num.intValue != 0
    }
    return false
  }

  static func windowAttributes(_ element: AXUIElement) -> AXWindowMetadata? {
    let attrs: [CFString] = [
      kAXRoleAttribute as CFString,
      kAXSubroleAttribute as CFString,
      kAXTitleAttribute as CFString,
      kAXDocumentAttribute as CFString,
      kAXMinimizedAttribute as CFString,
    ]
    var valuesRef: CFArray?
    if AXUIElementCopyMultipleAttributeValues(element, attrs as CFArray, [], &valuesRef) == .success,
      let values = valuesRef as? [Any]
    {
      let role = values.count > 0 ? (values[0] as? String ?? "") : ""
      if !role.isEmpty && role != "AXWindow" {
        return nil
      }
      let subrole = values.count > 1 ? (values[1] as? String ?? "") : ""
      if subrole == "AXUnknown" {
        return nil
      }
      let title = values.count > 2 ? (values[2] as? String ?? "") : ""
      let documentUrl = values.count > 3 ? (values[3] as? String ?? "") : ""
      let isMinimized = values.count > 4 ? (values[4] as? NSNumber)?.boolValue ?? false : false
      return AXWindowMetadata(title: title, subrole: subrole, documentUrl: documentUrl, isMinimized: isMinimized)
    }

    guard stringAttr(element, kAXRoleAttribute) == "AXWindow" else {
      return nil
    }
    let subrole = stringAttr(element, kAXSubroleAttribute)
    if subrole == "AXUnknown" {
      return nil
    }
    return AXWindowMetadata(
      title: stringAttr(element, kAXTitleAttribute),
      subrole: subrole,
      documentUrl: stringAttr(element, kAXDocumentAttribute),
      isMinimized: boolAttr(element, kAXMinimizedAttribute)
    )
  }

  static func buildWindowSpaceMap(cid: Int32) -> [CGWindowID: Int] {
    var widToSpace: [CGWindowID: Int] = [:]
    guard let displays = CGSCopyManagedDisplaySpaces(cid) as? [[String: Any]] else {
      return widToSpace
    }
    var spaceIndex = 0
    for display in displays {
      guard let spaces = display["Spaces"] as? [[String: Any]] else { continue }
      for space in spaces {
        spaceIndex += 1
        let spaceId = (space["id64"] as? Int) ?? (space["ManagedSpaceID"] as? Int) ?? 0
        guard spaceId > 0 else { continue }
        var setTags: UInt64 = 0
        var clearTags: UInt64 = 0
        let wids =
          CGSCopyWindowsWithOptionsAndTags(cid, 0, [spaceId] as CFArray, 0x2, &setTags, &clearTags) as? [Int] ?? []
        for rawWid in wids where rawWid > 0 {
          let wid = CGWindowID(rawWid)
          if widToSpace[wid] == nil {
            widToSpace[wid] = spaceIndex
          }
        }
      }
    }
    return widToSpace
  }

  static func discoverAXWindowElements(
    pid: Int32,
    expectedWindowIds: Set<CGWindowID>,
    maxElementId: UInt64 = 250,
    verifyRoleForDirectCandidates: Bool = false,
    skipProbesIfWindowListEmpty: Bool = false
  ) -> [CGWindowID: AXUIElement] {
    var found: [CGWindowID: AXUIElement] = [:]

    let app = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(app, 0.25)

    let windows = copyAttr(app, kAXWindowsAttribute) as? [AXUIElement]
    if let wins = windows {
      for win in wins {
        let wid = windowId(of: win)
        guard wid > 0, found[wid] == nil else { continue }
        if verifyRoleForDirectCandidates && stringAttr(win, kAXRoleAttribute) != "AXWindow" {
          continue
        }
        found[wid] = win
      }
    }

    var remaining = expectedWindowIds.subtracting(found.keys)
    if !expectedWindowIds.isEmpty && remaining.isEmpty {
      return found
    }

    for attr in [kAXMainWindowAttribute, kAXFocusedWindowAttribute] {
      if let rawWin = copyAttr(app, attr) {
        let win = rawWin as! AXUIElement
        let wid = windowId(of: win)
        guard wid > 0, found[wid] == nil else { continue }
        if verifyRoleForDirectCandidates && stringAttr(win, kAXRoleAttribute) != "AXWindow" {
          continue
        }
        found[wid] = win
        remaining.remove(wid)
      }
    }

    if !expectedWindowIds.isEmpty && remaining.isEmpty {
      return found
    }

    // A failed AX read is inconclusive. Only an explicit empty list, corroborated
    // by the main and focused window checks, can skip the accessory-app scan.
    if skipProbesIfWindowListEmpty && windows?.isEmpty == true && found.isEmpty {
      return found
    }

    probeAXWindows(pid: pid, maxElementId: maxElementId, remaining: remaining, found: &found)
    return found
  }

  static func handleList(
    appName: String? = nil,
    appPath: String? = nil,
    allowedPids: Set<Int32>? = nil,
    capture: UnsafeMutablePointer<[NativeWindowOutput]>? = nil
  ) throws {
    let cid = CGSMainConnectionID()
    let widToSpace = buildWindowSpaceMap(cid: cid)
    let rawWindows =
      CGWindowListCopyWindowInfo([.optionAll, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []

    var candidates: [CGWindowCandidate] = []
    var pidToWids: [Int32: Set<CGWindowID>] = [:]
    var appMetaByPid: [Int32: AppMetadata] = [:]

    func metadata(for pid: Int32) -> AppMetadata? {
      if let cached = appMetaByPid[pid] { return cached }
      guard let runningApp = NSRunningApplication(processIdentifier: pid) else { return nil }
      let resolved = AppMetadata(
        bundlePath: runningApp.bundleURL?.path,
        localizedName: runningApp.localizedName,
        isHidden: runningApp.isHidden,
        isRegular: runningApp.activationPolicy == .regular,
        isProhibited: runningApp.activationPolicy == .prohibited
      )
      appMetaByPid[pid] = resolved
      return resolved
    }

    for (frontOrder, entry) in rawWindows.enumerated() {
      let layer = entry[kCGWindowLayer as String] as? Int ?? -1
      guard layer == 0 else { continue }

      let alpha = entry[kCGWindowAlpha as String] as? Double ?? 1.0
      guard alpha > 0 else { continue }

      let bounds = entry[kCGWindowBounds as String] as? [String: Double] ?? [:]
      let width = bounds["Width"] ?? 0
      let height = bounds["Height"] ?? 0
      guard width >= 50 && height >= 50 else { continue }

      let rawWid = entry[kCGWindowNumber as String] as? Int ?? 0
      let rawPid = entry[kCGWindowOwnerPID as String] as? Int ?? 0
      guard rawWid > 0 && rawPid > 0 else { continue }

      let wid = CGWindowID(rawWid)
      let pid = Int32(rawPid)
      let ownerName = entry[kCGWindowOwnerName as String] as? String ?? ""
      // Scope owners before AX discovery; a browser or single-app refresh must not wait on unrelated apps.
      if let appName, ownerName != appName { continue }
      if let appPath, !appPath.isEmpty {
        guard metadata(for: pid)?.bundlePath == appPath else { continue }
      } else if let allowedPids, !allowedPids.contains(pid) {
        continue
      }
      // Minimized windows and windows of hidden apps may belong to no Space.
      // Keep them for Accessibility validation before deciding whether to emit them.
      let spaceIndex = widToSpace[wid] ?? 0
      let cgTitle = entry[kCGWindowName as String] as? String ?? ""

      let candidate = CGWindowCandidate(
        wid: wid,
        pid: pid,
        app: ownerName,
        cgTitle: cgTitle,
        space: spaceIndex,
        frame: WindowFrame(
          x: bounds["X"] ?? 0,
          y: bounds["Y"] ?? 0,
          w: width,
          h: height
        ),
        frontOrder: frontOrder
      )
      candidates.append(candidate)
      pidToWids[pid, default: []].insert(wid)
    }

    for pid in pidToWids.keys {
      _ = metadata(for: pid)
    }

    let pidsWithSpace = Set(candidates.filter { $0.space > 0 }.map { $0.pid })
    let pidEntries = pidToWids.compactMap { pid, wids -> (Int32, Set<CGWindowID>, Bool)? in
      let meta = appMetaByPid[pid]
      let offSpace = !pidsWithSpace.contains(pid)
      if offSpace && meta?.isProhibited == true { return nil }
      // Keep full discovery for regular apps, hidden windows and every desktop Space.
      let accessoryOnly = offSpace && meta?.isRegular == false && meta?.isHidden == false
      return (pid, wids, accessoryOnly)
    }
    var axMetadataByWid: [CGWindowID: AXWindowMetadata] = [:]
    let lock = NSLock()

    if AXIsProcessTrusted() {
      DispatchQueue.concurrentPerform(iterations: pidEntries.count) { index in
        let (pid, wids, accessoryOnly) = pidEntries[index]
        let discovered = discoverAXWindowElements(
          pid: pid, expectedWindowIds: wids, skipProbesIfWindowListEmpty: accessoryOnly
        )
        var localMeta: [CGWindowID: AXWindowMetadata] = [:]

        for (wid, axWin) in discovered where wids.contains(wid) {
          if let meta = windowAttributes(axWin) {
            localMeta[wid] = meta
          }
        }

        lock.lock()
        for (wid, meta) in localMeta {
          axMetadataByWid[wid] = meta
        }
        lock.unlock()
      }
    }

    // Reject off-space utility windows before deciding whether a process needs the CG fallback.
    let eligibleCandidates = candidates.filter { candidate in
      if candidate.space > 0 { return true }
      if let meta = axMetadataByWid[candidate.wid] {
        return ["AXStandardWindow", "AXDialog", "AXSystemDialog"].contains(meta.subrole)
          && (meta.isMinimized || appMetaByPid[candidate.pid]?.isHidden == true)
      }
      // Regular apps can keep their UI off-space without exposing any AX windows.
      // Retain the regular app's CG records for the existing AX/reopen fallback.
      return appMetaByPid[candidate.pid]?.isRegular == true && !pidsWithSpace.contains(candidate.pid)
    }

    var pidsWithAX = Set<Int32>()
    for candidate in eligibleCandidates where axMetadataByWid[candidate.wid] != nil {
      pidsWithAX.insert(candidate.pid)
    }

    var outputs: [NativeWindowOutput] = []
    for candidate in eligibleCandidates {
      let appMeta = appMetaByPid[candidate.pid]
      if let meta = axMetadataByWid[candidate.wid] {
        outputs.append(
          NativeWindowOutput(
            id: Int(candidate.wid),
            pid: candidate.pid,
            app: candidate.app,
            title: !meta.title.isEmpty ? meta.title : candidate.cgTitle,
            space: candidate.space,
            frame: candidate.frame,
            subrole: meta.subrole.isEmpty ? nil : meta.subrole,
            documentUrl: meta.documentUrl.isEmpty ? nil : meta.documentUrl,
            bundlePath: appMeta?.bundlePath,
            localizedName: appMeta?.localizedName,
            hasAxReference: true,
            frontOrder: candidate.frontOrder,
            isMinimized: meta.isMinimized,
            isHidden: appMeta?.isHidden
          )
        )
      } else if !pidsWithAX.contains(candidate.pid) {
        outputs.append(
          NativeWindowOutput(
            id: Int(candidate.wid),
            pid: candidate.pid,
            app: candidate.app,
            title: candidate.cgTitle,
            space: candidate.space,
            frame: candidate.frame,
            subrole: nil,
            documentUrl: nil,
            bundlePath: appMeta?.bundlePath,
            localizedName: appMeta?.localizedName,
            hasAxReference: false,
            frontOrder: candidate.frontOrder,
            isMinimized: nil,
            isHidden: appMeta?.isHidden
          )
        )
      }
    }

    if let capture {
      capture.pointee = outputs
      return
    }
    let encoded = try JSONEncoder().encode(outputs)
    print(String(data: encoded, encoding: .utf8) ?? "[]")
  }

  static func collectRunningApplications() -> [RunningApplicationOutput] {
    NSWorkspace.shared.runningApplications
      .filter { $0.activationPolicy == .regular && !$0.isTerminated }
      .map { app in
        RunningApplicationOutput(
          pid: app.processIdentifier,
          bundlePath: app.bundleURL?.path,
          localizedName: app.localizedName ?? app.bundleURL?.deletingPathExtension().lastPathComponent ?? "Application",
          isHidden: app.isHidden,
          launchTimeMs: app.launchDate.map { Int64($0.timeIntervalSince1970 * 1000) }
        )
      }
  }

  static func handleApplications() throws {
    let data = try JSONEncoder().encode(collectRunningApplications())
    print(String(decoding: data, as: UTF8.self))
  }

  static func handleDesktopSnapshot() throws {
    var windows: [NativeWindowOutput] = []
    try handleList(capture: &windows)
    let applications = collectRunningApplications()
    let data = try JSONEncoder().encode(DesktopSnapshotOutput(windows: windows, applications: applications))
    print(String(decoding: data, as: UTF8.self))
  }

  static func handleScopedWindows(args: [String]) throws {
    let appPath = args.first ?? ""
    let pids = Set(args.dropFirst().compactMap { Int32($0) }.filter { $0 > 0 })
    if appPath.isEmpty && pids.isEmpty {
      print("[]")
      return
    }
    try handleList(
      appName: nil,
      appPath: appPath.isEmpty ? nil : appPath,
      allowedPids: pids.isEmpty ? nil : pids
    )
  }

  static func readProcessAXWindows(pid: Int32, deadline: TimeInterval) -> [AXFallbackWindowOutput]? {
    guard ProcessInfo.processInfo.systemUptime < deadline else { return nil }
    guard let runningApp = NSRunningApplication(processIdentifier: pid), !runningApp.isTerminated else {
      return nil
    }
    let isHidden = runningApp.isHidden
    let app = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(app, 0.5)
    var rawWindows: CFTypeRef?
    let error = AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &rawWindows)
    if error == .noValue || error == .attributeUnsupported {
      return []
    }
    guard error == .success, let elements = rawWindows as? [AXUIElement] else {
      return nil
    }

    let attrs: [CFString] = [
      kAXRoleAttribute as CFString,
      kAXSubroleAttribute as CFString,
      kAXTitleAttribute as CFString,
      kAXMinimizedAttribute as CFString,
    ]
    var preliminary: [(index: Int, subrole: String, title: String, isMinimized: Bool?)] = []
    for (offset, element) in elements.enumerated() {
      // An incomplete list cannot establish whether a title is unique.
      guard ProcessInfo.processInfo.systemUptime < deadline else { return nil }
      AXUIElementSetMessagingTimeout(element, 0.25)
      var valuesRef: CFArray?
      if AXUIElementCopyMultipleAttributeValues(element, attrs as CFArray, [], &valuesRef) == .success,
        let values = valuesRef as? [Any]
      {
        let role = (values.count > 0 ? values[0] as? String : nil) ?? stringAttr(element, kAXRoleAttribute)
        guard role == "AXWindow" else { continue }
        let subrole = (values.count > 1 ? values[1] as? String : nil) ?? ""
        let title = (values.count > 2 ? values[2] as? String : nil) ?? ""
        let isMinimized: Bool?
        if values.count > 3 {
          if let flag = values[3] as? Bool {
            isMinimized = flag
          } else if let num = values[3] as? NSNumber {
            isMinimized = num.intValue != 0
          } else {
            isMinimized = nil
          }
        } else {
          isMinimized = nil
        }
        preliminary.append((index: offset + 1, subrole: subrole, title: title, isMinimized: isMinimized))
      } else {
        guard ProcessInfo.processInfo.systemUptime < deadline else { return nil }
        guard stringAttr(element, kAXRoleAttribute) == "AXWindow" else { continue }
        let subrole = stringAttr(element, kAXSubroleAttribute)
        let title = stringAttr(element, kAXTitleAttribute)
        let rawMin = copyAttr(element, kAXMinimizedAttribute)
        let isMinimized: Bool?
        if let flag = rawMin as? Bool {
          isMinimized = flag
        } else if let num = rawMin as? NSNumber {
          isMinimized = num.intValue != 0
        } else {
          isMinimized = nil
        }
        preliminary.append((index: offset + 1, subrole: subrole, title: title, isMinimized: isMinimized))
      }
    }

    guard ProcessInfo.processInfo.systemUptime < deadline else { return nil }
    var counts: [String: Int] = [:]
    for item in preliminary {
      counts["\(item.subrole)\u{001f}\(item.title)", default: 0] += 1
    }
    return preliminary.map { item in
      AXFallbackWindowOutput(
        pid: pid,
        index: item.index,
        subrole: item.subrole,
        title: item.title,
        isMinimized: item.isMinimized,
        isHidden: isHidden,
        isAmbiguous: (counts["\(item.subrole)\u{001f}\(item.title)"] ?? 0) > 1
      )
    }
  }

  static func handleAXWindows(args: [String]) throws {
    guard AXIsProcessTrusted() else {
      throw NSError(
        domain: "MacOSWindows",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "Accessibility permission is required to read windows."]
      )
    }
    var seen = Set<Int32>()
    var pids: [Int32] = []
    for arg in args {
      if let pid = Int32(arg), pid > 0, seen.insert(pid).inserted {
        pids.append(pid)
      }
    }
    var results: [String: NullableAXWindows] = [:]
    let lock = NSLock()
    // Leave headroom in the ten-second helper timeout for in-flight AX calls and encoding.
    let batchDeadline = ProcessInfo.processInfo.systemUptime + 8
    DispatchQueue.concurrentPerform(iterations: pids.count) { index in
      let pid = pids[index]
      let deadline = min(batchDeadline, ProcessInfo.processInfo.systemUptime + 1.5)
      let value: NullableAXWindows =
        if let windows = readProcessAXWindows(pid: pid, deadline: deadline) {
          .windows(windows)
        } else {
          .failed
        }
      lock.lock()
      results[String(pid)] = value
      lock.unlock()
    }
    let data = try JSONEncoder().encode(results)
    print(String(decoding: data, as: UTF8.self))
  }

  static func resolveOwnerPid(for targetWid: CGWindowID, explicitPid: Int32?) -> Int32? {
    // .optionIncludingWindow can omit hidden windows. Ask for the exact ID instead.
    // CoreGraphics expects raw window IDs in a CFArray without object callbacks.
    var rawID = UnsafeRawPointer(bitPattern: UInt(targetWid))
    guard let ids = CFArrayCreate(nil, &rawID, 1, nil),
      let descriptions = CGWindowListCreateDescriptionFromArray(ids) as? [[String: Any]],
      let entry = descriptions.first,
      entry[kCGWindowNumber as String] as? Int == Int(targetWid),
      let owner = entry[kCGWindowOwnerPID as String] as? Int,
      let pid = Int32(exactly: owner), pid > 0,
      explicitPid == nil || explicitPid == pid
    else { return nil }
    return pid
  }

  static func handleFocus(args: [String]) throws {
    guard AXIsProcessTrusted() else {
      throw NSError(
        domain: "MacOSWindows",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "Accessibility permission is required to focus windows."]
      )
    }
    guard let firstArg = args.first, let rawWid = UInt32(firstArg), rawWid > 0 else {
      throw NSError(
        domain: "MacOSWindows",
        code: 2,
        userInfo: [NSLocalizedDescriptionKey: "Invalid window ID."]
      )
    }

    let targetWid = CGWindowID(rawWid)
    let explicitPid = args.count > 1 ? Int32(args[1]) : nil

    guard let ownerPid = resolveOwnerPid(for: targetWid, explicitPid: explicitPid) else {
      throw NSError(
        domain: "MacOSWindows",
        code: 3,
        userInfo: [NSLocalizedDescriptionKey: "Window no longer exists."]
      )
    }

    if args.count > 2 {
      let appName = args[2]
      let appPath = args.count > 3 ? args[3] : ""
      let owner = NSRunningApplication(processIdentifier: ownerPid)
      let matchesApplication: Bool
      if !appPath.isEmpty {
        matchesApplication = owner?.bundleURL?.path == appPath
      } else {
        let bundleName = owner?.bundleURL?.deletingPathExtension().lastPathComponent
        matchesApplication = owner?.localizedName == appName || bundleName == appName
      }
      guard matchesApplication else {
        throw NSError(
          domain: "MacOSWindows", code: 3,
          userInfo: [NSLocalizedDescriptionKey: "Window no longer belongs to the selected application. Refresh the list."]
        )
      }
    }

    let discovered = discoverAXWindowElements(
      pid: ownerPid,
      expectedWindowIds: [targetWid],
      maxElementId: 2000,
      verifyRoleForDirectCandidates: true
    )
    guard let targetWindow = discovered[targetWid] else {
      throw NSError(
        domain: "MacOSWindows",
        code: 4,
        userInfo: [NSLocalizedDescriptionKey: "No Accessibility reference for this window. Refresh the list."]
      )
    }

    try focusWindow(targetWindow, pid: ownerPid, windowId: targetWid, setFocused: true)
    print("ok")
  }

  static func run(args: [String]) throws {
    guard let command = args.first else {
      throw NSError(domain: "MacOSWindows", code: 1, userInfo: [NSLocalizedDescriptionKey: "Missing command"])
    }
    switch command {
    case "list":
      let appName = args.dropFirst().first
      guard appName != "", args.count <= 3 else {
        throw NSError(domain: "MacOSWindows", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid application filter"])
      }
      try handleList(appName: appName, appPath: args.dropFirst(2).first)
    case "applications": try handleApplications()
    case "focus": try handleFocus(args: Array(args.dropFirst()))
    default: throw NSError(domain: "MacOSWindows", code: 1, userInfo: [NSLocalizedDescriptionKey: "Unknown command"])
    }
  }
}
