import Foundation

let maxWindows = 10, tiledTolerance = 30.0, matchTolerance = 40.0, tileAspect = 1.2
let snapshotTtlMs = 12.0 * 60.0 * 60.0 * 1000.0

struct Rect: Codable, Sendable, Equatable { var x, y, width, height: Double }
struct Bounds: Codable, Sendable, Equatable { let id: String; let x, y, width, height: Double }
struct WinInfo: Sendable, Equatable { let id: String; let pid: Int; let appName: String; let rect: Rect }
struct ScreenInfo: Sendable, Equatable { let id: String; let frame, visible: Rect }
struct Snapshot: Codable, Sendable, Equatable { let savedAt: Double; let ids: [String]; let windows, tiled: [Bounds] }

struct TilePlan: Sendable {
  let cacheKey: String; let isRestore: Bool
  let moves: [(win: WinInfo, target: Rect)]
  let originals: [Bounds]; let ids: [String]
  let targetAppName: String?; let extraCount: Int; let errorHud: String?
}

func baseLayout(_ count: Int) -> [[Int]] {
  switch count {
  case 1: return [[1]]
  case 2: return [[1, 2]]
  case 3: return [[1, 3], [2, 3]]
  case 4: return [[1, 2], [3, 4]]
  case 5: return [[1, 2, 5, 5], [3, 4, 5, 5]]
  case 6: return [[1, 2, 3], [4, 5, 6]]
  case 7: return [[1, 2, 3, 4], [5, 6, 7, 7]]
  case 8: return [[1, 2, 3, 4], [5, 6, 7, 8]]
  case 9: return [[1, 2, 3], [4, 5, 6], [7, 8, 9]]
  default: return [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10]]
  }
}

func transpose(_ g: [[Int]]) -> [[Int]] { (0..<g[0].count).map { c in g.map { $0[c] } } }

func renumber(_ g: [[Int]]) -> [[Int]] {
  var seen: [Int: Int] = [:]
  return g.map { $0.map { n in
    if n == 0 { return 0 }
    if let s = seen[n] { return s }
    let s = seen.count + 1; seen[n] = s; return s
  } }
}

func computeFrames(_ grid: [[Int]], area: Rect, gap: Double) -> [(index: Int, rect: Rect)] {
  let rows = grid.count, cols = grid[0].count
  let cellW = (area.width - gap * Double(cols + 1)) / Double(cols)
  let cellH = (area.height - gap * Double(rows + 1)) / Double(rows)
  var ext: [Int: (minC: Int, maxC: Int, minR: Int, maxR: Int)] = [:]
  for r in 0..<rows {
    for c in 0..<cols where grid[r][c] != 0 {
      let n = grid[r][c]
      ext[n] = ext[n].map { (min($0.minC, c), max($0.maxC, c), min($0.minR, r), max($0.maxR, r)) } ?? (c, c, r, r)
    }
  }
  return ext.keys.sorted().map { n in
    let e = ext[n]!
    let l = (gap + Double(e.minC) * (cellW + gap)).rounded()
    let r = (gap + Double(e.maxC) * (cellW + gap) + cellW).rounded()
    let t = (gap + Double(e.minR) * (cellH + gap)).rounded()
    let b = (gap + Double(e.maxR) * (cellH + gap) + cellH).rounded()
    return (n - 1, Rect(x: area.x + l, y: area.y + t, width: r - l, height: b - t))
  }
}

func aspectPenalty(_ grid: [[Int]], area: Rect, gap: Double) -> Double {
  let frames = computeFrames(grid, area: Rect(x: 0, y: 0, width: area.width, height: area.height), gap: gap)
  if frames.isEmpty { return .infinity }
  var total = 0.0
  for f in frames {
    if f.rect.width <= 0 || f.rect.height <= 0 { return .infinity }
    total += abs(log((f.rect.width / f.rect.height) / tileAspect))
  }
  return total / Double(frames.count)
}

func layoutFor(_ count: Int, area: Rect, gap: Double) -> [[Int]] {
  let base = baseLayout(count), flipped = renumber(transpose(base))
  return aspectPenalty(flipped, area: area, gap: gap) < aspectPenalty(base, area: area, gap: gap) ? flipped : base
}

func screenOf(_ r: Rect, screens: [ScreenInfo]) -> ScreenInfo? {
  var best: ScreenInfo?, bestArea = 0.0
  for s in screens {
    let ow = min(r.x + r.width, s.frame.x + s.frame.width) - max(r.x, s.frame.x)
    let oh = min(r.y + r.height, s.frame.y + s.frame.height) - max(r.y, s.frame.y)
    if ow > 0 && oh > 0 && ow * oh > bestArea { bestArea = ow * oh; best = s }
  }
  return best
}

func isNearSlot(_ a: Rect, _ b: Bounds, tolerance: Double = tiledTolerance) -> Bool {
  abs(a.x - b.x) <= tolerance && abs(a.y - b.y) <= tolerance
    && abs(a.width - b.width) <= tolerance && abs(a.height - b.height) <= tolerance
}

func snapshotCacheKey(scope: String, screenId: String, app: String?) -> String {
  scope == "all" ? "original-bounds:all:\(screenId)" : "original-bounds:app:\(screenId):\((app ?? "").lowercased())"
}

// Exact minimum-weight maximum-cardinality matching (falls back to greedy when count > 12).
func matchGroup(_ group: [Rect], _ ax: [(rect: Rect, eligible: Bool)], tolerance: Double = matchTolerance) -> [Int: Int] {
  var adj = Array(repeating: [(i: Int, d: Double)](), count: group.count)
  for (g, m) in group.enumerated() {
    for (i, w) in ax.enumerated() where w.eligible {
      let dx = w.rect.x - m.x, dy = w.rect.y - m.y, dw = w.rect.width - m.width, dh = w.rect.height - m.height
      if abs(dx) <= tolerance && abs(dy) <= tolerance && abs(dw) <= tolerance && abs(dh) <= tolerance {
        adj[g].append((i, dx * dx + dy * dy + dw * dw + dh * dh))
      }
    }
    adj[g].sort { ($0.d, $0.i) < ($1.d, $1.i) }
  }
  if group.count > 12 {
    let pairs = adj.enumerated().flatMap { g, es in es.map { (g: g, i: $0.i, d: $0.d) } }.sorted { ($0.d, $0.g, $0.i) < ($1.d, $1.g, $1.i) }
    var used = Set<Int>(), res: [Int: Int] = [:]
    for p in pairs where res[p.g] == nil && !used.contains(p.i) { used.insert(p.i); res[p.g] = p.i }
    return res
  }
  var suf = Array(repeating: 0, count: group.count + 1)
  for g in stride(from: group.count - 1, through: 0, by: -1) { suf[g] = suf[g + 1] + (adj[g].isEmpty ? 0 : 1) }
  var bestCnt = -1, bestDist = Double.infinity, bestMap: [Int: Int] = [:], cur: [Int: Int] = [:], used = Set<Int>()
  func dfs(_ g: Int, _ cnt: Int, _ dist: Double) {
    if cnt + suf[g] < bestCnt || (cnt + suf[g] == bestCnt && dist >= bestDist) { return }
    if g == group.count {
      if cnt > bestCnt || (cnt == bestCnt && dist < bestDist) { bestCnt = cnt; bestDist = dist; bestMap = cur }
      return
    }
    for e in adj[g] where !used.contains(e.i) {
      used.insert(e.i); cur[g] = e.i; dfs(g + 1, cnt + 1, dist + e.d); cur.removeValue(forKey: g); used.remove(e.i)
    }
    dfs(g + 1, cnt, dist)
  }
  dfs(0, 0, 0)
  return bestMap
}

func verifySetResult(from: Rect, target: Rect, actual: Rect?, errCode: Int32, tolerance: Double = matchTolerance) -> Bool {
  if errCode == 0 { return true }
  guard let a = actual else { return false }
  let posOk = abs(a.x - target.x) <= tolerance && abs(a.y - target.y) <= tolerance
  let sizeOk = abs(a.width - target.width) <= tolerance && abs(a.height - target.height) <= tolerance
  let moved = abs(a.x - from.x) > 10 || abs(a.y - from.y) > 10 || abs(a.width - from.width) > 10 || abs(a.height - from.height) > 10
  return posOk && (sizeOk || moved)
}

func planAction(
  scope: String, screen: ScreenInfo, targetAppName: String?, tileable: [WinInfo],
  gap: Double, snapshots: [String: Snapshot], nowMs: Double, ttlMs: Double = snapshotTtlMs
) -> TilePlan {
  let sorted = tileable.sorted { (Int($0.id) ?? 0) < (Int($1.id) ?? 0) }
  let extra = max(0, sorted.count - maxWindows), targets = Array(sorted.prefix(maxWindows))
  let key = snapshotCacheKey(scope: scope, screenId: screen.id, app: targetAppName)
  let ids = targets.map(\.id).sorted()
  var preserved: [Bounds]?
  if let snap = snapshots[key], nowMs - snap.savedAt < ttlMs, snap.ids == ids {
    let tiledById = Dictionary(uniqueKeysWithValues: snap.tiled.map { ($0.id, $0) })
    if !tiledById.isEmpty && targets.allSatisfy({ w in tiledById[w.id].map { isNearSlot(w.rect, $0) } ?? false }) {
      let byId = Dictionary(uniqueKeysWithValues: targets.map { ($0.id, $0) })
      let restores = snap.windows.compactMap { s -> (WinInfo, Rect)? in byId[s.id].map { ($0, Rect(x: s.x, y: s.y, width: s.width, height: s.height)) } }
      return TilePlan(cacheKey: key, isRestore: true, moves: restores, originals: snap.windows, ids: ids, targetAppName: targetAppName, extraCount: 0, errorHud: nil)
    }
    preserved = snap.windows
  }
  let frames = computeFrames(layoutFor(targets.count, area: screen.visible, gap: gap), area: screen.visible, gap: gap).filter { $0.index < targets.count && $0.rect.width > 0 && $0.rect.height > 0 }
  if frames.isEmpty {
    return TilePlan(cacheKey: key, isRestore: false, moves: [], originals: [], ids: ids, targetAppName: targetAppName, extraCount: extra, errorHud: "Gap too large for this screen size")
  }
  let moves = frames.map { (targets[$0.index], $0.rect) }
  let originals = preserved ?? moves.map { w, _ in Bounds(id: w.id, x: w.rect.x, y: w.rect.y, width: w.rect.width, height: w.rect.height) }
  return TilePlan(cacheKey: key, isRestore: false, moves: moves, originals: originals, ids: ids, targetAppName: targetAppName, extraCount: extra, errorHud: nil)
}

func formatHud(isRestore: Bool, succeeded: Int, targetAppName: String?, failedCount: Int, extraCount: Int) -> String {
  if isRestore {
    if succeeded == 0 { return "Failed to restore windows" }
    return "Restored \(succeeded) window\(succeeded == 1 ? "" : "s")\(failedCount > 0 ? " (\(failedCount) failed)" : "")"
  }
  if succeeded == 0 { return "Failed to move any window" }
  let app = targetAppName.map { "\($0) " } ?? ""
  let notes = [failedCount > 0 ? "\(failedCount) failed" : nil, extraCount > 0 ? "\(extraCount) untouched" : nil].compactMap { $0 }
  return "Tiled \(succeeded) \(app)window\(succeeded == 1 ? "" : "s")\(notes.isEmpty ? "" : " (\(notes.joined(separator: ", ")))")"
}
