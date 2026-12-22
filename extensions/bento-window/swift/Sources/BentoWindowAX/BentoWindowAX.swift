import AppKit
import ApplicationServices
import RaycastSwiftMacros

struct RunRequest: Decodable {
  let scope: String; let appNames, excluded: [String]; let gap, nowMs: Double; let snapshots: [String: Snapshot]
}

struct RunResult: Encodable {
  let trusted: Bool; let hud: String; let logDetail, cacheKey, removeCacheKey: String?; let newSnapshot: Snapshot?
}

private final class Locked<T>: @unchecked Sendable {
  private let lock = NSLock(); private var value: T
  init(_ value: T) { self.value = value }
  func withLock<R>(_ body: (inout T) -> R) -> R { lock.lock(); defer { lock.unlock() }; return body(&value) }
}

private struct SendableBox<T>: @unchecked Sendable { let v: T }
private let axTimeout: Float = 0.4
private let excludedSubroles: Set<String> = [
  kAXDialogSubrole, kAXSystemDialogSubrole, kAXFloatingWindowSubrole, "AXSystemFloatingWindow", "AXSheet", "AXDrawer",
]

private func settable(_ el: AXUIElement, _ attr: String) -> Bool {
  var ok = DarwinBoolean(false)
  return AXUIElementIsAttributeSettable(el, attr as CFString, &ok) == .success && ok.boolValue
}

private func readFrame(_ w: AXUIElement) -> Rect? {
  var values: CFArray?
  guard AXUIElementCopyMultipleAttributeValues(w, [kAXPositionAttribute, kAXSizeAttribute] as CFArray, [], &values) == .success,
    let vs = values as? [AnyObject], vs.count == 2
  else { return nil }
  var p = CGPoint.zero, s = CGSize.zero
  guard CFGetTypeID(vs[0]) == AXValueGetTypeID(), AXValueGetValue(vs[0] as! AXValue, .cgPoint, &p),
    CFGetTypeID(vs[1]) == AXValueGetTypeID(), AXValueGetValue(vs[1] as! AXValue, .cgSize, &s)
  else { return nil }
  return Rect(x: p.x, y: p.y, width: s.width, height: s.height)
}

private func readWindows(_ app: AXUIElement) -> [(el: AXUIElement, rect: Rect, eligible: Bool)]? {
  AXUIElementSetMessagingTimeout(app, axTimeout)
  var raw: CFTypeRef?
  guard AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &raw) == .success,
    let elements = raw as? [AXUIElement]
  else { return nil }
  let attrs = [kAXPositionAttribute, kAXSizeAttribute, kAXSubroleAttribute, kAXMinimizedAttribute, "AXFullScreen"] as CFArray
  return elements.map { w in
    var values: CFArray?, p = CGPoint.zero, s = CGSize.zero, subrole: String?, minimized = false, fullScreen = false
    if AXUIElementCopyMultipleAttributeValues(w, attrs, [], &values) == .success, let vs = values as? [AnyObject], vs.count == 5 {
      if CFGetTypeID(vs[0]) == AXValueGetTypeID() { AXValueGetValue(vs[0] as! AXValue, .cgPoint, &p) }
      if CFGetTypeID(vs[1]) == AXValueGetTypeID() { AXValueGetValue(vs[1] as! AXValue, .cgSize, &s) }
      subrole = vs[2] as? String; minimized = (vs[3] as? Bool) ?? false; fullScreen = (vs[4] as? Bool) ?? false
    }
    let ok = s.width >= 100 && s.height >= 50 && !minimized && !fullScreen && (subrole == nil || !excludedSubroles.contains(subrole!))
    return (w, Rect(x: p.x, y: p.y, width: s.width, height: s.height), ok && settable(w, kAXSizeAttribute) && settable(w, kAXPositionAttribute))
  }
}

private func groupByPid<T>(_ items: [T], _ pid: (T) -> Int) -> [(pid: Int, items: [T])] {
  var order: [Int] = [], map: [Int: [T]] = [:]
  for it in items { let p = pid(it); if map[p] == nil { order.append(p) }; map[p, default: []].append(it) }
  return order.map { ($0, map[$0]!) }
}

// Probe each PID concurrently and retain matched AXUIElement and app handles for reuse.
private func probeConcurrent(_ candidates: [WinInfo]) -> (wins: [WinInfo], handles: [String: AXUIElement], apps: [Int: AXUIElement]) {
  let groups = groupByPid(candidates, \.pid)
  let state = Locked<(ids: Set<String>, handles: [String: AXUIElement], apps: [Int: AXUIElement])>(([], [:], [:]))
  DispatchQueue.concurrentPerform(iterations: groups.count) { idx in
    let (pid, group) = groups[idx]
    let sorted = group.sorted { (Int($0.id) ?? 0) < (Int($1.id) ?? 0) }
    let app = AXUIElementCreateApplication(pid_t(pid))
    guard let ax = readWindows(app) else { return }
    let matched = matchGroup(sorted.map(\.rect), ax.map { ($0.rect, $0.eligible) })
    if matched.isEmpty { return }
    state.withLock { st in
      st.apps[pid] = app
      for (g, i) in matched { st.ids.insert(sorted[g].id); st.handles[sorted[g].id] = ax[i].el }
    }
  }
  return state.withLock { st in (candidates.filter { st.ids.contains($0.id) }, st.handles, st.apps) }
}

@raycast func executeTile(req: RunRequest) -> RunResult {
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  var allWins: [WinInfo] = [], menubars: [Rect] = []
  let excluded = Set(req.excluded.map { $0.lowercased() })
  for d in list {
    guard let bd = d[kCGWindowBounds as String] as? NSDictionary, let b = CGRect(dictionaryRepresentation: bd) else { continue }
    let layer = d[kCGWindowLayer as String] as? Int ?? -1
    if layer == 24 && b.width >= 300 && b.height <= 60 { menubars.append(Rect(x: b.minX, y: b.minY, width: b.width, height: b.height)); continue }
    if layer != 0 || (d[kCGWindowAlpha as String] as? Double) == 0 || b.width < 100 || b.height < 50 { continue }
    let app = d[kCGWindowOwnerName as String] as? String ?? "", lower = app.lowercased()
    if lower == "raycast" || lower == "raycast beta" || excluded.contains(lower) { continue }
    allWins.append(WinInfo(id: String(d[kCGWindowNumber as String] as? Int ?? 0), pid: d[kCGWindowOwnerPID as String] as? Int ?? 0, appName: app, rect: Rect(x: b.minX, y: b.minY, width: b.width, height: b.height)))
  }

  let allScreens = NSScreen.screens
  guard !allScreens.isEmpty else { return RunResult(trusted: AXIsProcessTrusted(), hud: "No screens detected", logDetail: nil, cacheKey: nil, removeCacheKey: nil, newSnapshot: nil) }
  guard AXIsProcessTrusted() else { return RunResult(trusted: false, hud: "", logDetail: nil, cacheKey: nil, removeCacheKey: nil, newSnapshot: nil) }

  let h0 = allScreens[0].frame.height
  let screens: [ScreenInfo] = allScreens.enumerated().map { i, s in
    let f = s.frame, v = s.visibleFrame
    let frame = Rect(x: f.minX, y: h0 - f.maxY, width: f.width, height: f.height)
    var vis = Rect(x: v.minX, y: h0 - v.maxY, width: v.width, height: v.height)
    if let bar = menubars.first(where: { abs($0.x - frame.x) <= 2 && abs($0.y - frame.y) <= 2 && abs($0.width - frame.width) <= 2 }) {
      let diff = bar.height - (vis.y - frame.y); if diff > 0 { vis.y += diff; vis.height -= diff }
    }
    let id = (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value.description ?? String(i)
    return ScreenInfo(id: id, frame: frame, visible: vis)
  }
  let m = NSEvent.mouseLocation, cursor = CGPoint(x: m.x, y: h0 - m.y)
  let active = screens.first { cursor.x >= $0.frame.x && cursor.x < $0.frame.x + $0.frame.width && cursor.y >= $0.frame.y && cursor.y < $0.frame.y + $0.frame.height } ?? screens[0]
  let onActive = allWins.filter { screenOf($0.rect, screens: screens)?.id == active.id }

  var probed: (wins: [WinInfo], handles: [String: AXUIElement], apps: [Int: AXUIElement]) = ([], [:], [:]), targetApp: String?
  if req.scope == "all" {
    probed = probeConcurrent(onActive)
  } else if !req.appNames.isEmpty {
    for name in req.appNames {
      let subset = onActive.filter { $0.appName.lowercased() == name.lowercased() }
      if !subset.isEmpty { let res = probeConcurrent(subset); if !res.wins.isEmpty { probed = res; targetApp = res.wins[0].appName; break } }
    }
  } else {
    var tried = Set<String>()
    for w in onActive where tried.insert(w.appName.lowercased()).inserted {
      let res = probeConcurrent(onActive.filter { $0.appName.lowercased() == w.appName.lowercased() })
      if !res.wins.isEmpty { probed = res; targetApp = res.wins[0].appName; break }
    }
  }

  if probed.wins.isEmpty {
    let msg = req.scope == "all" ? "No tileable windows on the active desktop" : (req.appNames.isEmpty ? "No tileable window to detect target app" : "No tileable windows found (\(req.appNames.joined(separator: ", ")))")
    return RunResult(trusted: true, hud: msg, logDetail: nil, cacheKey: nil, removeCacheKey: nil, newSnapshot: nil)
  }

  let plan = planAction(scope: req.scope, screen: active, targetAppName: targetApp, tileable: probed.wins, gap: req.gap, snapshots: req.snapshots, nowMs: req.nowMs)
  if let errHud = plan.errorHud { return RunResult(trusted: true, hud: errHud, logDetail: nil, cacheKey: nil, removeCacheKey: nil, newSnapshot: nil) }

  let moveGroups = groupByPid(plan.moves, { $0.win.pid })
  let handlesBox = SendableBox(v: probed.handles), appsBox = SendableBox(v: probed.apps)
  let out = Locked<(achieved: [Bounds], failed: [String])>(([], []))

  DispatchQueue.concurrentPerform(iterations: moveGroups.count) { idx in
    let (pid, group) = moveGroups[idx], enhancedAttr = "AXEnhancedUserInterface" as CFString
    let app = appsBox.v[pid] ?? AXUIElementCreateApplication(pid_t(pid))
    var restoreEnhanced = false
    if group.contains(where: { $0.win.rect != $0.target }) {
      var v: CFTypeRef?
      if AXUIElementCopyAttributeValue(app, enhancedAttr, &v) == .success, (v as? Bool) == true {
        AXUIElementSetAttributeValue(app, enhancedAttr, kCFBooleanFalse); restoreEnhanced = true
      }
    }
    defer { if restoreEnhanced { AXUIElementSetAttributeValue(app, enhancedAttr, kCFBooleanTrue) } }

    var pending: [(win: WinInfo, target: Rect, code: Int32)] = [], written = Set<String>()
    for (w, t) in group {
      guard let el = handlesBox.v[w.id] else { out.withLock { $0.failed.append("\(w.id)(\(w.appName))[handle:0]") }; continue }
      if w.rect == t { continue }
      written.insert(w.id)
      var sz = CGSize(width: t.width, height: t.height), pt = CGPoint(x: t.x, y: t.y)
      let sv = AXValueCreate(.cgSize, &sz)!, pv = AXValueCreate(.cgPoint, &pt)!
      let e1 = AXUIElementSetAttributeValue(el, kAXSizeAttribute as CFString, sv)
      let ep = AXUIElementSetAttributeValue(el, kAXPositionAttribute as CFString, pv)
      let need2 = t.width > w.rect.width || t.height > w.rect.height || e1 != .success
      let e2 = need2 ? AXUIElementSetAttributeValue(el, kAXSizeAttribute as CFString, sv) : .success
      if ep != .success || !(need2 ? (e2 == .success) : (e1 == .success)) {
        pending.append((w, t, (ep != .success ? ep : (need2 ? e2 : e1)).rawValue))
      }
    }
    if restoreEnhanced { AXUIElementSetAttributeValue(app, enhancedAttr, kCFBooleanTrue); restoreEnhanced = false }

    var localAch: [Bounds] = [], localMap: [String: Rect] = [:], localFail: [String] = []
    for (w, _) in group {
      guard let el = handlesBox.v[w.id], let r = written.contains(w.id) ? readFrame(el) : w.rect else { continue }
      localMap[w.id] = r; localAch.append(Bounds(id: w.id, x: r.x, y: r.y, width: r.width, height: r.height))
    }
    for p in pending where !verifySetResult(from: p.win.rect, target: p.target, actual: localMap[p.win.id], errCode: p.code) {
      localFail.append("\(p.win.id)(\(p.win.appName))[set:\(p.code)]")
    }
    out.withLock { $0.achieved.append(contentsOf: localAch); $0.failed.append(contentsOf: localFail) }
  }

  let (achieved, failLogs) = out.withLock { ($0.achieved, $0.failed) }
  let succeeded = max(0, plan.moves.count - failLogs.count)
  let logDetail = failLogs.isEmpty ? nil : "\(plan.isRestore ? "applyMoves(restore)" : "applyMoves") failed: \(failLogs.joined(separator: ", "))"
  let hud = formatHud(isRestore: plan.isRestore, succeeded: succeeded, targetAppName: plan.targetAppName, failedCount: failLogs.count, extraCount: plan.extraCount)
  if plan.isRestore {
    return RunResult(trusted: true, hud: hud, logDetail: logDetail, cacheKey: nil, removeCacheKey: plan.cacheKey, newSnapshot: nil)
  }
  let snap = succeeded > 0 ? Snapshot(savedAt: req.nowMs, ids: plan.ids, windows: plan.originals, tiled: achieved) : nil
  return RunResult(trusted: true, hud: hud, logDetail: logDetail, cacheKey: snap != nil ? plan.cacheKey : nil, removeCacheKey: nil, newSnapshot: snap)
}
