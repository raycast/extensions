// Renders every FileKit icon in light and dark variants.
//
//   swift scripts/render-icons.swift assets            # writes assets/<name>.png and <name>@dark.png
//   swift scripts/render-icons.swift /tmp/out sheet    # also writes a contact sheet
//
// Style: a flat tile (graphite in dark mode, white in light mode) with a two-tone glyph in the
// command's accent color. No gradients, no SF Symbols: every glyph is drawn here with paths and
// system-font text.

import AppKit

let S: CGFloat = 512

// MARK: Colors

func rgb(_ hex: UInt32, _ alpha: CGFloat = 1) -> NSColor {
  NSColor(
    srgbRed: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
    blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
}

enum Accent {
  case blue, orange, green, yellow, amber, purple, pink, indigo, teal, graphite, git, mint, red

  func color(dark: Bool) -> NSColor {
    switch self {
    case .blue: return dark ? rgb(0x0A84FF) : rgb(0x007AFF)
    case .orange: return dark ? rgb(0xFF9F0A) : rgb(0xF08700)
    case .green: return dark ? rgb(0x30D158) : rgb(0x1FA846)
    case .yellow: return dark ? rgb(0xFFD60A) : rgb(0xE0A800)
    case .amber: return dark ? rgb(0xD6A266) : rgb(0xA8743A)
    case .purple: return dark ? rgb(0xBF5AF2) : rgb(0xA43FD6)
    case .pink: return dark ? rgb(0xFF375F) : rgb(0xF0244E)
    case .indigo: return dark ? rgb(0x7D7AFF) : rgb(0x5856D6)
    case .teal: return dark ? rgb(0x64D2FF) : rgb(0x0F9BD7)
    case .graphite: return dark ? rgb(0xC7C7CC) : rgb(0x636366)
    case .git: return dark ? rgb(0xFF6A3D) : rgb(0xE24E22)
    case .mint: return dark ? rgb(0x63E6BE) : rgb(0x0FA37F)
    case .red: return dark ? rgb(0xFF453A) : rgb(0xE5352B)
    }
  }
}

// MARK: Drawing state

var dark = true
var P = NSColor.white  // primary glyph color
var F = NSColor.white  // tinted fill
var T = NSColor.black  // tile color, for cut-outs
let LW: CGFloat = 24

func setAccent(_ a: Accent) {
  P = a.color(dark: dark)
  F = P.withAlphaComponent(dark ? 0.22 : 0.14)
  T = dark ? rgb(0x1C1C1E) : rgb(0xFFFFFF)
}

func stroke(_ p: NSBezierPath, _ c: NSColor = P, _ w: CGFloat = LW) {
  p.lineWidth = w
  p.lineCapStyle = .round
  p.lineJoinStyle = .round
  c.setStroke()
  p.stroke()
}

func fill(_ p: NSBezierPath, _ c: NSColor = F) {
  c.setFill()
  p.fill()
}

func shape(_ p: NSBezierPath) {
  fill(p)
  stroke(p)
}

func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat) -> NSBezierPath {
  NSBezierPath(roundedRect: NSRect(x: x, y: y, width: w, height: h), xRadius: r, yRadius: r)
}

func circle(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) -> NSBezierPath {
  NSBezierPath(ovalIn: NSRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2))
}

func line(_ pts: [(CGFloat, CGFloat)]) -> NSBezierPath {
  let p = NSBezierPath()
  p.move(to: NSPoint(x: pts[0].0, y: pts[0].1))
  for pt in pts.dropFirst() { p.line(to: NSPoint(x: pt.0, y: pt.1)) }
  return p
}

func polygon(_ pts: [(CGFloat, CGFloat)]) -> NSBezierPath {
  let p = line(pts)
  p.close()
  return p
}

/// Rounded corner helper: a path through points with every corner rounded by r.
func rounded(_ pts: [(CGFloat, CGFloat)], _ r: CGFloat) -> NSBezierPath {
  let p = NSBezierPath()
  let n = pts.count
  func pt(_ i: Int) -> NSPoint { NSPoint(x: pts[(i + n) % n].0, y: pts[(i + n) % n].1) }
  func toward(_ a: NSPoint, _ b: NSPoint, _ d: CGFloat) -> NSPoint {
    let len = hypot(b.x - a.x, b.y - a.y)
    let t = min(d, len / 2) / len
    return NSPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t)
  }
  p.move(to: toward(pt(0), pt(1), r))
  for i in 1...n {
    let corner = pt(i)
    p.line(to: toward(corner, pt(i - 1), r))
    p.curve(to: toward(corner, pt(i + 1), r), controlPoint1: corner, controlPoint2: corner)
  }
  p.close()
  return p
}

func text(_ s: String, _ cx: CGFloat, _ cy: CGFloat, _ size: CGFloat, _ weight: NSFont.Weight = .bold,
          mono: Bool = false, color: NSColor = P) {
  var font = mono ? NSFont.monospacedSystemFont(ofSize: size, weight: weight) : NSFont.systemFont(ofSize: size, weight: weight)
  if !mono, let d = font.fontDescriptor.withDesign(.rounded) { font = NSFont(descriptor: d, size: size) ?? font }
  let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
  let str = NSAttributedString(string: s, attributes: attrs)
  let b = str.size()
  // Center on the cap height rather than the line box, so glyphs sit optically centered.
  // Center the cap height, not the line box, so text sits optically centered.
  let capCenter = (font.ascender - font.capHeight / 2)
  str.draw(at: NSPoint(x: cx - b.width / 2, y: cy - capCenter + (b.height - font.ascender + font.descender) * 0.0))
}

// MARK: Base shapes (top-left origin; y grows downward)

/// A document with a folded top-right corner.
func doc(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat = 196, _ h: CGFloat = 252, lines: Bool = true) {
  let fold: CGFloat = 62
  let body = rounded([(x, y), (x + w - fold, y), (x + w, y + fold), (x + w, y + h), (x, y + h)], 30)
  shape(body)
  stroke(line([(x + w - fold, y + 6), (x + w - fold, y + fold), (x + w - 6, y + fold)]))
  if lines {
    for (i, len) in [0.62, 0.62, 0.4].enumerated() {
      let ly = y + fold + 46 + CGFloat(i) * 44
      stroke(line([(x + 44, ly), (x + 44 + (w - 88) * CGFloat(len) / 0.62, ly)]), P.withAlphaComponent(0.55), 20)
    }
  }
}

func folder(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat = 272, _ h: CGFloat = 208) {
  let tab: CGFloat = 40
  let back = rounded([(x, y), (x + w * 0.36, y), (x + w * 0.36 + 34, y + tab), (x + w, y + tab), (x + w, y + h), (x, y + h)], 26)
  shape(back)
  stroke(line([(x + 12, y + tab + 30), (x + w - 12, y + tab + 30)]), P.withAlphaComponent(0.55), 18)
}

func clipboard(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat = 204, _ h: CGFloat = 262) {
  shape(rect(x, y + 22, w, h - 22, 34))
  let clip = rect(x + w / 2 - 50, y, 100, 52, 18)
  fill(clip, T)
  stroke(clip)
}

func frame(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat = 272, _ h: CGFloat = 216) {
  shape(rect(x, y, w, h, 34))
  // sun and mountains
  fill(circle(x + w * 0.68, y + h * 0.32, 22), P)
  let m = polygon([(x + 28, y + h - 30), (x + w * 0.36, y + h * 0.44), (x + w * 0.58, y + h - 30)])
  fill(m, P)
  let m2 = polygon([(x + w * 0.44, y + h - 30), (x + w * 0.7, y + h * 0.58), (x + w - 28, y + h - 30)])
  fill(m2, P.withAlphaComponent(0.6))
}

func window(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat = 292, _ h: CGFloat = 232) {
  shape(rect(x, y, w, h, 36))
  stroke(line([(x + 12, y + 62), (x + w - 12, y + 62)]), P.withAlphaComponent(0.55), 16)
  for i in 0..<3 { fill(circle(x + 40 + CGFloat(i) * 30, y + 32, 9), P.withAlphaComponent(0.8)) }
}

func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat = 268, _ h: CGFloat = 220) {
  shape(rect(x, y + 56, w, h - 56, 26))
  shape(rect(x - 14, y, w + 28, 70, 22))
  // zipper
  for i in 0..<4 {
    let zy = y + 92 + CGFloat(i) * 26
    stroke(line([(x + w / 2 - 14, zy), (x + w / 2 + 14, zy)]), P, 14)
  }
}

// MARK: Badges

enum Badge: Equatable {
  case plus, bolt, arrowRight, arrowDown, arrowUp, star, ellipsis, play, sparkle, resize, check, pencil, arrowUpRight
  case minus, lock, unlock, rotate, image, drop, shrink, key, search, label(String)
}

func badge(_ kind: Badge, _ cx: CGFloat = 364, _ cy: CGFloat = 364, _ r: CGFloat = 78) {
  fill(circle(cx, cy, r + 14), T)  // cut-out ring
  fill(circle(cx, cy, r), P)
  let g = T
  let w: CGFloat = 20
  switch kind {
  case .plus:
    stroke(line([(cx - 32, cy), (cx + 32, cy)]), g, w)
    stroke(line([(cx, cy - 32), (cx, cy + 32)]), g, w)
  case .bolt:
    fill(polygon([(cx + 8, cy - 44), (cx - 30, cy + 8), (cx - 2, cy + 8), (cx - 10, cy + 46), (cx + 30, cy - 8), (cx + 2, cy - 8)]), g)
  case .arrowRight:
    stroke(line([(cx - 30, cy), (cx + 28, cy)]), g, w)
    stroke(line([(cx + 4, cy - 26), (cx + 30, cy), (cx + 4, cy + 26)]), g, w)
  case .arrowDown:
    stroke(line([(cx, cy - 30), (cx, cy + 28)]), g, w)
    stroke(line([(cx - 26, cy + 4), (cx, cy + 30), (cx + 26, cy + 4)]), g, w)
  case .arrowUp:
    stroke(line([(cx, cy + 30), (cx, cy - 28)]), g, w)
    stroke(line([(cx - 26, cy - 4), (cx, cy - 30), (cx + 26, cy - 4)]), g, w)
  case .arrowUpRight:
    stroke(line([(cx - 24, cy + 24), (cx + 22, cy - 22)]), g, w)
    stroke(line([(cx - 10, cy - 26), (cx + 26, cy - 26), (cx + 26, cy + 10)]), g, w)
  case .star:
    var pts: [(CGFloat, CGFloat)] = []
    for i in 0..<10 {
      let a = -CGFloat.pi / 2 + CGFloat(i) * .pi / 5
      let rr: CGFloat = i % 2 == 0 ? 44 : 19
      pts.append((cx + cos(a) * rr, cy + sin(a) * rr + 3))
    }
    fill(rounded(pts, 4), g)
  case .ellipsis:
    for i in -1...1 { fill(circle(cx + CGFloat(i) * 26, cy, 10), g) }
  case .play:
    fill(rounded([(cx - 18, cy - 32), (cx + 34, cy), (cx - 18, cy + 32)], 8), g)
  case .sparkle:
    let p = NSBezierPath()
    p.move(to: NSPoint(x: cx, y: cy - 44))
    p.curve(to: NSPoint(x: cx + 44, y: cy), controlPoint1: NSPoint(x: cx + 6, y: cy - 6), controlPoint2: NSPoint(x: cx + 6, y: cy - 6))
    p.curve(to: NSPoint(x: cx, y: cy + 44), controlPoint1: NSPoint(x: cx + 6, y: cy + 6), controlPoint2: NSPoint(x: cx + 6, y: cy + 6))
    p.curve(to: NSPoint(x: cx - 44, y: cy), controlPoint1: NSPoint(x: cx - 6, y: cy + 6), controlPoint2: NSPoint(x: cx - 6, y: cy + 6))
    p.curve(to: NSPoint(x: cx, y: cy - 44), controlPoint1: NSPoint(x: cx - 6, y: cy - 6), controlPoint2: NSPoint(x: cx - 6, y: cy - 6))
    fill(p, g)
  case .resize:
    stroke(line([(cx - 26, cy + 26), (cx + 26, cy - 26)]), g, 16)
    stroke(line([(cx + 2, cy - 28), (cx + 28, cy - 28), (cx + 28, cy - 2)]), g, 16)
    stroke(line([(cx - 28, cy + 2), (cx - 28, cy + 28), (cx - 2, cy + 28)]), g, 16)
  case .check:
    stroke(line([(cx - 28, cy + 2), (cx - 8, cy + 24), (cx + 30, cy - 22)]), g, w)
  case .pencil:
    let p = rounded([(cx + 16, cy - 40), (cx + 40, cy - 16), (cx - 14, cy + 38), (cx - 40, cy + 40), (cx - 38, cy + 14)], 5)
    fill(p, g)
  case .minus:
    stroke(line([(cx - 32, cy), (cx + 32, cy)]), g, w)
  case .lock, .unlock:
    fill(rect(cx - 30, cy - 4, 60, 46, 10), g)
    let shackle = NSBezierPath()
    shackle.move(to: NSPoint(x: cx - 18, y: cy - 4))
    shackle.line(to: NSPoint(x: cx - 18, y: cy - 18))
    shackle.appendArc(withCenter: NSPoint(x: cx, y: cy - 18), radius: 18, startAngle: 180, endAngle: 0, clockwise: false)
    if kind == .lock { shackle.line(to: NSPoint(x: cx + 18, y: cy - 4)) }
    stroke(shackle, g, 12)
    fill(circle(cx, cy + 16, 6), P)
  case .rotate:
    let arc = NSBezierPath()
    arc.appendArc(withCenter: NSPoint(x: cx, y: cy + 2), radius: 28, startAngle: 230, endAngle: 140, clockwise: false)
    stroke(arc, g, 16)
    fill(rounded([(cx - 40, cy - 30), (cx - 4, cy - 40), (cx - 16, cy - 6)], 4), g)
  case .image:
    fill(rect(cx - 36, cy - 28, 72, 56, 12), g)
    fill(polygon([(cx - 26, cy + 18), (cx - 6, cy - 8), (cx + 12, cy + 18)]), P)
    fill(circle(cx + 16, cy - 10, 7), P)
  case .drop:
    let d = NSBezierPath()
    d.move(to: NSPoint(x: cx, y: cy - 42))
    d.curve(to: NSPoint(x: cx, y: cy + 38), controlPoint1: NSPoint(x: cx + 52, y: cy + 8), controlPoint2: NSPoint(x: cx + 36, y: cy + 38))
    d.curve(to: NSPoint(x: cx, y: cy - 42), controlPoint1: NSPoint(x: cx - 36, y: cy + 38), controlPoint2: NSPoint(x: cx - 52, y: cy + 8))
    fill(d, g)
  case .shrink:
    stroke(line([(cx, cy - 40), (cx, cy - 8)]), g, 14)
    stroke(line([(cx - 16, cy - 24), (cx, cy - 8), (cx + 16, cy - 24)]), g, 14)
    stroke(line([(cx, cy + 40), (cx, cy + 8)]), g, 14)
    stroke(line([(cx - 16, cy + 24), (cx, cy + 8), (cx + 16, cy + 24)]), g, 14)
  case .key:
    stroke(circle(cx - 14, cy - 12, 16), g, 12)
    stroke(line([(cx - 2, cy), (cx + 30, cy + 32)]), g, 12)
    stroke(line([(cx + 16, cy + 18), (cx + 6, cy + 28)]), g, 12)
  case .search:
    stroke(circle(cx - 6, cy - 6, 22), g, 12)
    stroke(line([(cx + 10, cy + 10), (cx + 30, cy + 30)]), g, 14)
  case .label(let s):
    text(s, cx, cy, s.count > 1 ? 50 : 70, .heavy, color: g)
  }
}

// MARK: Toolkit base shapes

/// The File Actions grid: four cells, the top-left one solid for the toolkit's glyph.
func toolkitGrid() {
  for (x, y, solid) in [(116.0, 116.0, true), (276.0, 116.0, false), (116.0, 276.0, false), (276.0, 276.0, false)] {
    let r = rect(CGFloat(x), CGFloat(y), 120, 120, 34)
    if solid { fill(r, P) } else { shape(r) }
  }
}

/// A strip of film: a frame with sprocket holes along the top and bottom.
func film(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat = 288, _ h: CGFloat = 220) {
  shape(rect(x, y, w, h, 30))
  for i in 0..<5 {
    let hx = x + 30 + CGFloat(i) * (w - 60) / 4 - 12
    fill(rect(hx, y + 18, 24, 20, 6), P)
    fill(rect(hx, y + h - 38, 24, 20, 6), P)
  }
  fill(rounded([(x + w / 2 - 26, y + h / 2 - 36), (x + w / 2 + 40, y + h / 2), (x + w / 2 - 26, y + h / 2 + 36)], 8), P)
}

/// A musical note (two joined eighth notes).
func note(_ x: CGFloat = 0, _ y: CGFloat = 0) {
  fill(circle(176 + x, 352 + y, 46), P)
  fill(circle(336 + x, 320 + y, 46), P)
  stroke(line([(216 + x, 352 + y), (216 + x, 140 + y)]), P, 26)
  stroke(line([(376 + x, 320 + y), (376 + x, 110 + y)]), P, 26)
  fill(polygon([(204 + x, 124 + y), (388 + x, 92 + y), (388 + x, 150 + y), (204 + x, 182 + y)]), P)
}

/// Audio level bars.
func bars(_ heights: [CGFloat], _ x0: CGFloat = 108, _ step: CGFloat = 50) {
  for (i, h) in heights.enumerated() {
    let x = x0 + CGFloat(i) * step
    stroke(line([(x, 256 - h / 2), (x, 256 + h / 2)]), P, 28)
  }
}

/// A timeline: a track with two trim handles.
func timeline(split: Bool) {
  if split {
    shape(rect(92, 196, 148, 120, 26))
    shape(rect(272, 196, 148, 120, 26))
  } else {
    fill(rect(92, 216, 328, 80, 24), F)
    shape(rect(168, 196, 176, 120, 22))
    for x in [168.0, 344.0] { stroke(line([(CGFloat(x), 168), (CGFloat(x), 344)]), P, 26) }
  }
  stroke(line([(92, 400), (420, 400)]), P.withAlphaComponent(0.55), 18)
  for x in stride(from: 112.0, through: 400.0, by: 48.0) {
    stroke(line([(CGFloat(x), 384), (CGFloat(x), 400)]), P.withAlphaComponent(0.55), 10)
  }
}

/// Small pages side by side.
func page(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ label: String? = nil) {
  let r = rect(x, y, w, h, 22)
  fill(r, T)
  shape(r)
  if let label { text(label, x + w / 2, y + h / 2, 64, .heavy) }
}

func shield(_ scale: CGFloat = 1) {
  let p = NSBezierPath()
  p.move(to: NSPoint(x: 256, y: 96))
  p.line(to: NSPoint(x: 392, y: 146))
  p.curve(to: NSPoint(x: 256, y: 420), controlPoint1: NSPoint(x: 392, y: 300), controlPoint2: NSPoint(x: 330, y: 380))
  p.curve(to: NSPoint(x: 120, y: 146), controlPoint1: NSPoint(x: 182, y: 380), controlPoint2: NSPoint(x: 120, y: 300))
  p.close()
  shape(p)
}

func scanCorners() {
  for (cx, cy, sx, sy) in [(104.0, 104.0, 1.0, 1.0), (408.0, 104.0, -1.0, 1.0), (104.0, 408.0, 1.0, -1.0), (408.0, 408.0, -1.0, -1.0)] {
    stroke(line([(cx, cy + 64 * sy), (cx, cy), (cx + 64 * sx, cy)]), P, 24)
  }
}

func disk() {
  shape(rect(96, 160, 300, 196, 40))
  stroke(line([(136, 300), (260, 300)]), P.withAlphaComponent(0.55), 18)
  fill(circle(330, 300, 16), P)
}

func eye() {
  let e = NSBezierPath()
  e.move(to: NSPoint(x: 96, y: 256))
  e.curve(to: NSPoint(x: 416, y: 256), controlPoint1: NSPoint(x: 176, y: 136), controlPoint2: NSPoint(x: 336, y: 136))
  e.curve(to: NSPoint(x: 96, y: 256), controlPoint1: NSPoint(x: 336, y: 376), controlPoint2: NSPoint(x: 176, y: 376))
  shape(e)
  fill(circle(256, 256, 56), P)
  fill(circle(276, 236, 16), T)
}

func locationPinSlashed() {
  let p = NSBezierPath()
  p.move(to: NSPoint(x: 256, y: 410))
  p.curve(to: NSPoint(x: 142, y: 214), controlPoint1: NSPoint(x: 210, y: 352), controlPoint2: NSPoint(x: 142, y: 290))
  p.appendArc(withCenter: NSPoint(x: 256, y: 214), radius: 114, startAngle: 180, endAngle: 0, clockwise: false)
  p.curve(to: NSPoint(x: 256, y: 410), controlPoint1: NSPoint(x: 370, y: 290), controlPoint2: NSPoint(x: 302, y: 352))
  p.close()
  shape(p)
  fill(circle(256, 210, 38), P)
  stroke(line([(140, 116), (380, 384)]), T, 56)
  stroke(line([(140, 116), (380, 384)]), P, 26)
}

// MARK: Icons

typealias Draw = () -> Void

let icons: [(String, Accent, Draw)] = [
  // Extension icon
  ("extension-icon", .blue, {
    let x: CGFloat = 172, y: CGFloat = 128, w: CGFloat = 212, h: CGFloat = 284, fold: CGFloat = 72
    // a second sheet behind: a kit of files
    fill(rounded([(x - 52, y - 32), (x + w - 52, y - 32), (x + w - 52, y + h - 32), (x - 52, y + h - 32)], 34), P.withAlphaComponent(0.38))
    fill(rounded([(x - 8, y - 6), (x + w - fold + 8, y - 6), (x + w + 6, y + fold - 8), (x + w + 6, y + h + 6), (x - 8, y + h + 6)], 38), T)
    fill(rounded([(x, y), (x + w - fold, y), (x + w, y + fold), (x + w, y + h), (x, y + h)], 34), P)
    fill(rounded([(x + w - fold, y), (x + w, y + fold), (x + w - fold, y + fold)], 10), P.withAlphaComponent(0.45))
    fill(polygon([(x + w - fold, y + 2), (x + w - 2, y + fold), (x + w - fold, y + fold)]), T.withAlphaComponent(0.35))
    // bolt cut-out: snappy
    let cx = x + w / 2, cy = y + h / 2 + 22
    fill(rounded([(cx + 18, cy - 92), (cx - 58, cy + 14), (cx - 6, cy + 14), (cx - 22, cy + 92), (cx + 58, cy - 14), (cx + 6, cy - 14)], 8), T)
  }),

  // Create
  ("new-file", .blue, { doc(132, 96); badge(.plus) }),
  ("quick-new-file", .blue, { doc(132, 96); badge(.bolt) }),
  ("new-folder", .blue, { folder(110, 120); badge(.plus) }),
  ("create-project", .blue, {
    folder(110, 120)
    text("{ }", 246, 238, 92, .bold, mono: true)
    badge(.sparkle)
  }),
  ("manage-templates", .blue, {
    let x: CGFloat = 132, y: CGFloat = 96
    let p = rounded([(x, y), (x + 134, y), (x + 196, y + 62), (x + 196, y + 252), (x, y + 252)], 30)
    fill(p)
    p.setLineDash([30, 26], count: 2, phase: 0)
    stroke(p)
    text("Aa", 230, 236, 84, .heavy)
    badge(.pencil)
  }),

  // Clipboard family
  ("new-from-clipboard", .orange, { clipboard(126, 96); badge(.plus) }),
  ("new-from-clipboard-as", .orange, { clipboard(126, 96); badge(.ellipsis) }),
  ("copy-path", .orange, {
    shape(rect(172, 150, 196, 236, 34))
    fill(rect(126, 104, 196, 236, 34), T)
    shape(rect(126, 104, 196, 236, 34))
    text("/", 224, 222, 150, .heavy)
  }),
  ("copy-relative-path", .orange, {
    shape(rect(172, 150, 196, 236, 34))
    fill(rect(126, 104, 196, 236, 34), T)
    shape(rect(126, 104, 196, 236, 34))
    text("~/", 224, 222, 112, .heavy)
  }),
  ("copy-filename", .orange, {
    shape(rect(172, 150, 196, 236, 34))
    fill(rect(126, 104, 196, 236, 34), T)
    shape(rect(126, 104, 196, 236, 34))
    text("Aa", 224, 222, 100, .heavy)
  }),
  ("copy-file-contents", .orange, {
    shape(rect(172, 150, 196, 236, 34))
    fill(rect(126, 104, 196, 236, 34), T)
    shape(rect(126, 104, 196, 236, 34))
    for (i, w) in [110.0, 110.0, 70.0].enumerated() {
      let ly = 176 + CGFloat(i) * 46
      stroke(line([(170, ly), (170 + CGFloat(w), ly)]), P, 22)
    }
  }),
  ("cut-files", .orange, {
    // scissors
    shape(circle(180, 340, 50))
    shape(circle(332, 340, 50))
    stroke(line([(214, 302), (344, 118)]), P, 28)
    stroke(line([(298, 302), (168, 118)]), P, 28)
    fill(circle(256, 216, 14), T)
  }),
  ("paste-here", .orange, { clipboard(126, 96); badge(.arrowDown) }),

  // Organize
  ("duplicate-files", .green, {
    let x: CGFloat = 112, y: CGFloat = 86
    shape(rounded([(x + 66, y + 44), (x + 66 + 134, y + 44), (x + 66 + 196, y + 44 + 62), (x + 66 + 196, y + 44 + 252), (x + 66, y + 44 + 252)], 30))
    fill(rounded([(x, y), (x + 134, y), (x + 196, y + 62), (x + 196, y + 252), (x, y + 252)], 30), T)
    doc(x, y, lines: false)
    badge(.plus)
  }),
  ("copy-to", .green, { doc(132, 96); badge(.arrowRight) }),
  ("move-to", .green, { folder(110, 120); badge(.arrowRight) }),
  ("batch-rename", .green, {
    for i in 0..<3 {
      let y = 130 + CGFloat(i) * 90
      shape(rect(96, y, 232, 66, 24))
      stroke(line([(130, y + 33), (130 + (i == 1 ? 150 : 110), y + 33)]), P.withAlphaComponent(i == 1 ? 1 : 0.6), 20)
    }
    // text cursor
    stroke(line([(382, 136), (382, 376)]), P, 22)
    stroke(line([(350, 128), (382, 146), (414, 128)]), P, 18)
    stroke(line([(350, 384), (382, 366), (414, 384)]), P, 18)
  }),
  ("manage-favorite-folders", .yellow, { folder(110, 120); badge(.star) }),

  // Archive
  ("compress-files", .amber, { box(122, 118); badge(.arrowDown) }),
  ("extract-archive", .amber, { box(122, 118); badge(.arrowUp) }),

  // Convert & images
  ("convert-files", .purple, {
    let top = NSBezierPath()
    top.appendArc(withCenter: NSPoint(x: 256, y: 256), radius: 120, startAngle: 200, endAngle: 340, clockwise: false)
    stroke(top, P, 30)
    let bottom = NSBezierPath()
    bottom.appendArc(withCenter: NSPoint(x: 256, y: 256), radius: 120, startAngle: 20, endAngle: 160, clockwise: false)
    stroke(bottom, P, 30)
    // arrow heads (flipped space: angles run clockwise on screen)
    fill(rounded([(352, 172), (392, 230), (322, 236)], 8), P)
    fill(rounded([(160, 340), (120, 282), (190, 276)], 8), P)
  }),
  ("resize-images", .pink, { frame(104, 112); badge(.resize) }),
  ("remove-image-metadata", .pink, {
    // location pin with a slash
    let p = NSBezierPath()
    p.move(to: NSPoint(x: 256, y: 410))
    p.curve(to: NSPoint(x: 142, y: 214), controlPoint1: NSPoint(x: 210, y: 352), controlPoint2: NSPoint(x: 142, y: 290))
    p.appendArc(withCenter: NSPoint(x: 256, y: 214), radius: 114, startAngle: 180, endAngle: 0, clockwise: false)
    p.curve(to: NSPoint(x: 256, y: 410), controlPoint1: NSPoint(x: 370, y: 290), controlPoint2: NSPoint(x: 302, y: 352))
    p.close()
    shape(p)
    fill(circle(256, 210, 38), P)
    stroke(line([(140, 116), (380, 384)]), T, 56)
    stroke(line([(140, 116), (380, 384)]), P, 26)
  }),
  ("optimize-images", .pink, { frame(104, 112); badge(.bolt) }),
  ("media-toolkit", .pink, { frame(104, 112); badge(.play) }),

  // Developer
  ("export-project-context", .indigo, {
    doc(110, 104, 200, 260, lines: false)
    text("{ }", 210, 226, 84, .bold, mono: true)
    badge(.arrowUpRight)
  }),

  // Intelligence
  ("ask-filekit", .purple, {
    // speech bubble with a sparkle
    let b = rounded([(104, 120), (408, 120), (408, 338), (236, 338), (160, 400), (172, 338), (104, 338)], 40)
    shape(b)
    func star(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) {
      let s = NSBezierPath()
      s.move(to: NSPoint(x: cx, y: cy - r))
      s.curve(to: NSPoint(x: cx + r, y: cy), controlPoint1: NSPoint(x: cx + r * 0.15, y: cy - r * 0.15), controlPoint2: NSPoint(x: cx + r * 0.15, y: cy - r * 0.15))
      s.curve(to: NSPoint(x: cx, y: cy + r), controlPoint1: NSPoint(x: cx + r * 0.15, y: cy + r * 0.15), controlPoint2: NSPoint(x: cx + r * 0.15, y: cy + r * 0.15))
      s.curve(to: NSPoint(x: cx - r, y: cy), controlPoint1: NSPoint(x: cx - r * 0.15, y: cy + r * 0.15), controlPoint2: NSPoint(x: cx - r * 0.15, y: cy + r * 0.15))
      s.curve(to: NSPoint(x: cx, y: cy - r), controlPoint1: NSPoint(x: cx - r * 0.15, y: cy - r * 0.15), controlPoint2: NSPoint(x: cx - r * 0.15, y: cy - r * 0.15))
      s.close()
      fill(s, P)
    }
    star(232, 228, 66)
    star(318, 186, 32)
  }),

  // Sync
  ("compare-sync", .teal, {
    folder(84, 176, 152, 128)
    folder(276, 176, 152, 128)
    stroke(line([(196, 372), (300, 372)]), P, 22)
    fill(rounded([(300, 348), (336, 372), (300, 396)], 6), P)
    stroke(line([(316, 116), (212, 116)]), P, 22)
    fill(rounded([(212, 92), (176, 116), (212, 140)], 6), P)
  }),

  // Security
  ("security-privacy", .indigo, {
    // shield with a keyhole
    let p = NSBezierPath()
    p.move(to: NSPoint(x: 256, y: 96))
    p.line(to: NSPoint(x: 392, y: 146))
    p.curve(to: NSPoint(x: 256, y: 420), controlPoint1: NSPoint(x: 392, y: 300), controlPoint2: NSPoint(x: 330, y: 380))
    p.curve(to: NSPoint(x: 120, y: 146), controlPoint1: NSPoint(x: 182, y: 380), controlPoint2: NSPoint(x: 120, y: 300))
    p.close()
    shape(p)
    fill(circle(256, 232, 34), P)
    fill(rounded([(242, 240), (270, 240), (280, 320), (232, 320)], 8), P)
  }),

  // Documents
  ("pdf-toolkit", .red, {
    doc(146, 108, 220, 286, lines: false)
    let label = rect(110, 262, 210, 96, 26)
    fill(label, T)
    fill(rect(122, 274, 186, 72, 18), P)
    text("PDF", 215, 310, 58, .heavy, color: T)
  }),
  ("recognize-text", .red, {
    // scan corners around "Aa"
    for (cx, cy, sx, sy) in [(112.0, 112.0, 1.0, 1.0), (400.0, 112.0, -1.0, 1.0), (112.0, 400.0, 1.0, -1.0), (400.0, 400.0, -1.0, -1.0)] {
      stroke(line([(cx, cy + 70 * sy), (cx, cy), (cx + 70 * sx, cy)]), P, 26)
    }
    fill(rect(156, 176, 200, 160, 30))
    text("Aa", 256, 256, 112, .bold)
  }),

  // Developer
  ("open-in-terminal", .graphite, {
    window(110, 140)
    stroke(line([(158, 250), (196, 282), (158, 314)]), P, 22)
    stroke(line([(222, 322), (300, 322)]), P, 22)
  }),
  ("open-in-editor", .teal, {
    window(110, 140)
    text("</>", 256, 286, 94, .bold, mono: true)
  }),
  ("open-in-git-client", .git, {
    stroke(line([(196, 140), (196, 372)]), P, 28)
    let curve = NSBezierPath()
    curve.move(to: NSPoint(x: 316, y: 180))
    curve.curve(to: NSPoint(x: 196, y: 330), controlPoint1: NSPoint(x: 316, y: 270), controlPoint2: NSPoint(x: 196, y: 250))
    stroke(curve, P, 28)
    for (x, y) in [(196.0, 130.0), (196.0, 382.0), (316.0, 150.0)] {
      fill(circle(CGFloat(x), CGFloat(y), 40), T)
      shape(circle(CGFloat(x), CGFloat(y), 34))
    }
  }),
  ("file-info", .graphite, {
    shape(circle(256, 256, 152))
    fill(circle(256, 178, 22), P)
    stroke(line([(256, 236), (256, 340)]), P, 34)
  }),
  ("checksum", .mint, {
    // shield with a hash
    let s = NSBezierPath()
    s.move(to: NSPoint(x: 256, y: 96))
    s.line(to: NSPoint(x: 384, y: 144))
    s.curve(to: NSPoint(x: 256, y: 416), controlPoint1: NSPoint(x: 384, y: 300), controlPoint2: NSPoint(x: 330, y: 380))
    s.curve(to: NSPoint(x: 128, y: 144), controlPoint1: NSPoint(x: 182, y: 380), controlPoint2: NSPoint(x: 128, y: 300))
    s.close()
    shape(s)
    text("#", 256, 252, 140, .heavy)
  }),

  // System
  ("undo-last-operation", .indigo, {
    let arc = NSBezierPath()
    arc.appendArc(withCenter: NSPoint(x: 268, y: 276), radius: 112, startAngle: 200, endAngle: 120, clockwise: false)
    stroke(arc, P, 34)
    fill(rounded([(110, 170), (196, 140), (184, 236)], 10), P)
  }),
  ("operation-history", .indigo, {
    shape(circle(256, 256, 150))
    stroke(line([(256, 172), (256, 262), (316, 304)]), P, 28)
    for i in 0..<12 where i % 3 == 0 {
      let a = CGFloat(i) * .pi / 6
      fill(circle(256 + cos(a) * 118, 256 + sin(a) * 118, 9), P.withAlphaComponent(0.7))
    }
  }),
  ("diagnostics", .mint, {
    shape(rect(104, 128, 304, 256, 52))
    stroke(line([(140, 268), (200, 268), (230, 200), (276, 330), (310, 238), (330, 268), (372, 268)]), P, 26)
  }),
  ("import-export-settings", .graphite, {
    shape(rect(104, 304, 304, 100, 34))
    stroke(line([(200, 272), (200, 112)]), P, 28)
    stroke(line([(160, 150), (200, 108), (240, 150)]), P, 28)
    stroke(line([(312, 112), (312, 272)]), P, 28)
    stroke(line([(272, 234), (312, 276), (352, 234)]), P, 28)
  }),
  ("manage-workflows", .purple, {
    stroke(line([(176, 176), (336, 256), (176, 336)]), P.withAlphaComponent(0.7), 22)
    for (x, y) in [(160.0, 160.0), (352.0, 256.0), (160.0, 352.0)] {
      let r = rect(CGFloat(x) - 58, CGFloat(y) - 58, 116, 116, 32)
      fill(r, T)
      shape(r)
    }
  }),
  ("run-workflow", .purple, {
    stroke(line([(160, 160), (300, 256), (160, 352)]), P.withAlphaComponent(0.7), 22)
    for (x, y) in [(160.0, 160.0), (160.0, 352.0)] {
      let r = rect(CGFloat(x) - 54, CGFloat(y) - 54, 108, 108, 30)
      fill(r, T)
      shape(r)
    }
    badge(.play, 330, 256, 84)
  }),
  ("file-actions", .blue, {
    let cells: [(CGFloat, CGFloat, Bool)] = [(116, 116, true), (276, 116, false), (116, 276, false), (276, 276, false)]
    for (x, y, solid) in cells {
      let r = rect(x, y, 120, 120, 34)
      if solid { fill(r, P) } else { shape(r) }
    }
    fill(rounded([(178 + 6, 140), (150, 182), (174, 182), (166, 214), (204, 168), (180, 168)], 4), T)
  }),
  // Toolkits (v2.10): the File Actions grid, with the toolkit's glyph in the solid cell.
  ("organize-toolkit", .green, {
    toolkitGrid()
    fill(rounded([(138, 146), (166, 146), (176, 158), (214, 158), (214, 208), (138, 208)], 8), T)
  }),
  ("finder-toolkit", .blue, {
    toolkitGrid()
    stroke(circle(170, 170, 26), T, 14)
    stroke(line([(188, 188), (206, 206)]), T, 16)
  }),
  ("developer-toolkit", .indigo, {
    toolkitGrid()
    text("</>", 176, 178, 44, .heavy, mono: true, color: T)
  }),
  ("automation-toolkit", .purple, {
    toolkitGrid()
    fill(rounded([(156, 140), (206, 176), (156, 212)], 6), T)
  }),
  // Organize & analyze (v1.5)
  ("smart-organize", .green, {
    folder(110, 120)
    for (i, w) in [150.0, 116.0, 82.0].enumerated() {
      let y = 228 + CGFloat(i) * 34
      stroke(line([(156, y), (156 + CGFloat(w), y)]), P, 20)
    }
    badge(.sparkle)
  }),
  ("manage-organize-rules", .green, {
    let funnel = rounded([(112, 128), (400, 128), (288, 272), (288, 380), (224, 412), (224, 272)], 22)
    shape(funnel)
    badge(.pencil)
  }),
  ("find-duplicates", .teal, {
    let x: CGFloat = 112, y: CGFloat = 86
    shape(rounded([(x + 66, y + 44), (x + 200, y + 44), (x + 262, y + 106), (x + 262, y + 296), (x + 66, y + 296)], 30))
    fill(rounded([(x, y), (x + 134, y), (x + 196, y + 62), (x + 196, y + 252), (x, y + 252)], 30), T)
    doc(x, y, lines: false)
    // "=" badge: identical contents
    fill(circle(364, 364, 92), T)
    fill(circle(364, 364, 78), P)
    stroke(line([(334, 346), (394, 346)]), T, 20)
    stroke(line([(334, 384), (394, 384)]), T, 20)
  }),
  ("analyze-folder", .teal, {
    let ring = circle(256, 256, 132)
    stroke(ring, P.withAlphaComponent(0.28), 64)
    let a1 = NSBezierPath()
    a1.appendArc(withCenter: NSPoint(x: 256, y: 256), radius: 132, startAngle: -90, endAngle: 120, clockwise: false)
    stroke(a1, P, 64)
    let a2 = NSBezierPath()
    a2.appendArc(withCenter: NSPoint(x: 256, y: 256), radius: 132, startAngle: 132, endAngle: 200, clockwise: false)
    stroke(a2, P.withAlphaComponent(0.6), 64)
    a1.lineCapStyle = .butt
  }),
  ("clean-up-storage", .teal, {
    // broom
    stroke(line([(388, 96), (268, 262)]), P, 32)
    let brush = rounded([(196, 226), (330, 300), (290, 420), (96, 324)], 26)
    shape(brush)
    stroke(line([(214, 240), (318, 298)]), P, 22)
    for i in 0..<3 {
      let t = CGFloat(i)
      stroke(line([(178 + t * 40, 330 + t * 18), (156 + t * 40, 382 + t * 14)]), P, 16)
    }
    // sparkle
    let cx: CGFloat = 392, cy: CGFloat = 352
    let p = NSBezierPath()
    p.move(to: NSPoint(x: cx, y: cy - 46))
    p.curve(to: NSPoint(x: cx + 46, y: cy), controlPoint1: NSPoint(x: cx + 6, y: cy - 6), controlPoint2: NSPoint(x: cx + 6, y: cy - 6))
    p.curve(to: NSPoint(x: cx, y: cy + 46), controlPoint1: NSPoint(x: cx + 6, y: cy + 6), controlPoint2: NSPoint(x: cx + 6, y: cy + 6))
    p.curve(to: NSPoint(x: cx - 46, y: cy), controlPoint1: NSPoint(x: cx - 6, y: cy + 6), controlPoint2: NSPoint(x: cx - 6, y: cy + 6))
    p.curve(to: NSPoint(x: cx, y: cy - 46), controlPoint1: NSPoint(x: cx - 6, y: cy - 6), controlPoint2: NSPoint(x: cx - 6, y: cy - 6))
    fill(p, P)
  }),
  ("select-files", .teal, {
    let marquee = rect(104, 112, 264, 224, 30)
    fill(marquee)
    marquee.setLineDash([30, 24], count: 2, phase: 0)
    stroke(marquee)
    fill(rect(140, 150, 80, 80, 18), P.withAlphaComponent(0.55))
    fill(rect(240, 150, 80, 80, 18), P.withAlphaComponent(0.55))
    let arrow = rounded([(300, 268), (412, 330), (360, 344), (392, 404), (364, 418), (334, 356), (300, 392)], 6)
    fill(arrow, T)
    let inner = rounded([(310, 286), (392, 332), (352, 342), (380, 398), (366, 404), (338, 348), (310, 376)], 4)
    fill(inner, P)
  }),
  // Developer toolkit (v1.6)
  ("format-data", .mint, {
    doc(132, 96, lines: false)
    text("{ }", 230, 250, 96, .bold, mono: true)
    badge(.check)
  }),
  ("compare-files", .teal, {
    shape(rect(100, 120, 140, 272, 30))
    shape(rect(272, 120, 140, 272, 30))
    for i in 0..<4 {
      let y = 176 + CGFloat(i) * 48
      stroke(line([(132, y), (132 + (i == 1 ? 52 : 76), y)]), P.withAlphaComponent(i == 1 ? 1 : 0.5), 18)
      stroke(line([(304, y), (304 + (i == 2 ? 52 : 76), y)]), P.withAlphaComponent(i == 2 ? 1 : 0.5), 18)
    }
  }),
  ("directory-tree", .graphite, {
    stroke(line([(170, 180), (170, 376), (262, 376)]), P, 22)
    stroke(line([(170, 250), (262, 250)]), P, 22)
    for (x, y, w) in [(112.0, 108.0, 116.0), (262.0, 214.0, 140.0), (262.0, 340.0, 140.0)] {
      let n = rect(CGFloat(x), CGFloat(y), CGFloat(w), 72, 22)
      fill(n, T)
      shape(n)
    }
  }),
  ("search-in-files", .teal, {
    doc(112, 92, 180, 236)
    fill(circle(318, 316, 92), T)
    shape(circle(318, 316, 70))
    stroke(line([(370, 368), (420, 418)]), P, 34)
  }),
  ("transform-text", .mint, {
    shape(rect(104, 112, 304, 288, 52))
    text("¶", 256, 256, 200, .bold)
  }),
  ("project-inspector", .teal, {
    window(110, 120, 292, 272)
    for (i, h) in [70.0, 130.0, 96.0].enumerated() {
      let x = 156 + CGFloat(i) * 72
      fill(rect(x, 360 - CGFloat(h), 48, CGFloat(h), 12), P.withAlphaComponent(i == 1 ? 1 : 0.6))
    }
  }),
  ("checksum-manifest", .mint, {
    shape(rect(112, 96, 288, 320, 40))
    for i in 0..<3 {
      let y = 168 + CGFloat(i) * 80
      stroke(line([(152, y), (172, y + 20), (206, y - 16)]), P, 20)
      stroke(line([(240, y + 2), (360, y + 2)]), P.withAlphaComponent(0.55), 20)
    }
  }),
  // Native macOS (v1.8)
  ("manage-tags", .orange, {
    let tag = rounded([(120, 196), (196, 120), (392, 120), (392, 392), (196, 392), (120, 316)], 30)
    shape(tag)
    fill(circle(190, 256, 28), P)
  }),
  ("search-files", .blue, {
    shape(circle(226, 226, 112))
    stroke(line([(310, 310), (396, 396)]), P, 40)
  }),
  ("finder-windows", .blue, {
    shape(rect(176, 104, 232, 180, 30))
    fill(rect(104, 196, 232, 196, 30), T)
    window(104, 196, 232, 196)
  }),
  ("go-to-folder", .blue, { folder(110, 120); badge(.arrowUpRight) }),
  ("drives", .graphite, {
    shape(rect(96, 168, 320, 176, 40))
    stroke(line([(140, 292), (300, 292)]), P.withAlphaComponent(0.55), 18)
    fill(circle(364, 292, 18), P)
  }),
  ("quick-look", .graphite, {
    let eye = NSBezierPath()
    eye.move(to: NSPoint(x: 96, y: 256))
    eye.curve(to: NSPoint(x: 416, y: 256), controlPoint1: NSPoint(x: 176, y: 136), controlPoint2: NSPoint(x: 336, y: 136))
    eye.curve(to: NSPoint(x: 96, y: 256), controlPoint1: NSPoint(x: 336, y: 376), controlPoint2: NSPoint(x: 176, y: 376))
    shape(eye)
    fill(circle(256, 256, 56), P)
    fill(circle(276, 236, 16), T)
  }),
  ("change-dates", .pink, {
    shape(rect(108, 132, 296, 264, 40))
    fill(rect(108, 132, 296, 72, 40), P)
    fill(rect(108, 180, 296, 24, 0), P)
    for x in [180.0, 332.0] { stroke(line([(CGFloat(x), 104), (CGFloat(x), 152)]), P, 24) }
    text("31", 256, 300, 110, .heavy)
  }),
]


// MARK: Toolkit tool icons (assets/tools): one per tool inside PDF, Media and Security toolkits

let toolIcons: [(String, Accent, Draw)] = [
  // PDF Toolkit
  ("pdf-merge", .red, {
    for (i, o) in [0.0, 1.0, 2.0].enumerated() {
      let d = CGFloat(o) * 44
      let r = rect(112 + d, 96 + d, 200, 248, 30)
      fill(r, T)
      if i == 2 { shape(r) } else { shape(r); fill(r, P.withAlphaComponent(0.12)) }
    }
    for (i, w) in [110.0, 110.0, 70.0].enumerated() {
      stroke(line([(244, 262 + CGFloat(i) * 40), (244 + CGFloat(w), 262 + CGFloat(i) * 40)]), P.withAlphaComponent(0.55), 18)
    }
  }),
  ("pdf-split", .red, {
    shape(rounded([(116, 96), (300, 96), (300, 232), (116, 232)], 28))
    shape(rounded([(212, 280), (396, 280), (396, 416), (212, 416)], 28))
    stroke(line([(96, 256), (416, 256)]), P, 18)
    for x in stride(from: 120.0, through: 400.0, by: 56.0) { fill(rect(CGFloat(x) - 4, 248, 16, 16, 4), T) }
  }),
  ("pdf-extract", .red, { doc(132, 96); badge(.arrowUpRight) }),
  ("pdf-delete", .red, { doc(132, 96); badge(.minus) }),
  ("pdf-reorder", .red, {
    page(96, 176, 136, 176, "1")
    page(280, 176, 136, 176, "2")
    let top = NSBezierPath()
    top.move(to: NSPoint(x: 164, y: 150))
    top.curve(to: NSPoint(x: 336, y: 150), controlPoint1: NSPoint(x: 190, y: 86), controlPoint2: NSPoint(x: 310, y: 86))
    stroke(top, P, 20)
    fill(rounded([(318, 132), (356, 140), (330, 172)], 4), P)
    let bottom = NSBezierPath()
    bottom.move(to: NSPoint(x: 348, y: 378))
    bottom.curve(to: NSPoint(x: 176, y: 378), controlPoint1: NSPoint(x: 322, y: 442), controlPoint2: NSPoint(x: 202, y: 442))
    stroke(bottom, P, 20)
    fill(rounded([(194, 396), (156, 388), (182, 356)], 4), P)
  }),
  ("pdf-rotate", .red, { doc(132, 96); badge(.rotate) }),
  ("pdf-compress", .red, { doc(132, 96); badge(.shrink) }),
  ("pdf-ocr", .red, {
    scanCorners()
    doc(170, 150, 172, 214, lines: false)
    text("Aa", 252, 276, 76, .bold)
  }),
  ("pdf-to-images", .red, { doc(132, 96); badge(.image) }),
  ("pdf-text", .red, { doc(132, 96); badge(.label("T")) }),
  ("pdf-copy-text", .red, {
    clipboard(126, 96)
    for (i, w) in [110.0, 110.0, 70.0].enumerated() {
      stroke(line([(176, 200 + CGFloat(i) * 48), (176 + CGFloat(w), 200 + CGFloat(i) * 48)]), P, 22)
    }
  }),
  ("pdf-protect", .red, { doc(132, 96); badge(.lock) }),
  ("pdf-unlock", .red, { doc(132, 96); badge(.unlock) }),
  ("pdf-watermark", .red, { doc(132, 96); badge(.drop) }),
  ("pdf-numbers", .red, { doc(132, 96); badge(.label("#")) }),
  ("pdf-details", .red, { doc(132, 96); badge(.pencil) }),
  ("pdf-fields", .red, {
    doc(132, 96, lines: false)
    for i in 0..<2 {
      let y = 200 + CGFloat(i) * 76
      stroke(rect(166, y, 128, 48, 12), P, 14)
    }
    stroke(line([(196, 212), (196, 236)]), P, 10)
  }),
  ("pdf-compare", .red, {
    shape(rect(100, 120, 140, 272, 30))
    shape(rect(272, 120, 140, 272, 30))
    for i in 0..<4 {
      let y = 176 + CGFloat(i) * 48
      stroke(line([(132, y), (132 + (i == 1 ? 52 : 76), y)]), P.withAlphaComponent(i == 1 ? 1 : 0.5), 18)
      stroke(line([(304, y), (304 + (i == 2 ? 52 : 76), y)]), P.withAlphaComponent(i == 2 ? 1 : 0.5), 18)
    }
  }),
  ("pdf-from-images", .red, { frame(104, 112); badge(.arrowRight) }),
  ("image-ocr", .red, {
    scanCorners()
    shape(rect(150, 172, 212, 168, 28))
    fill(polygon([(176, 312), (226, 236), (276, 312)]), P)
    fill(polygon([(240, 312), (290, 262), (338, 312)]), P.withAlphaComponent(0.6))
    fill(circle(316, 210, 16), P)
  }),

  // Media Toolkit: images
  ("image-rotate", .pink, { frame(104, 112); badge(.rotate) }),
  ("image-crop", .pink, {
    stroke(line([(176, 96), (176, 336), (416, 336)]), P, 30)
    stroke(line([(96, 176), (336, 176), (336, 416)]), P, 30)
    fill(rect(176, 176, 160, 160, 0), F)
  }),
  ("image-border", .pink, {
    shape(rect(96, 96, 320, 320, 40))
    fill(rect(150, 150, 212, 212, 24), T)
    frame(150, 150, 212, 212)
  }),
  ("image-thumbnails", .pink, {
    for (x, y) in [(100.0, 100.0), (268.0, 100.0), (100.0, 268.0), (268.0, 268.0)] {
      shape(rect(CGFloat(x), CGFloat(y), 144, 144, 26))
      fill(polygon([(CGFloat(x) + 22, CGFloat(y) + 120), (CGFloat(x) + 62, CGFloat(y) + 64), (CGFloat(x) + 102, CGFloat(y) + 120)]), P)
    }
  }),
  ("image-watermark", .pink, { frame(104, 112); badge(.drop) }),
  ("image-location", .pink, { locationPinSlashed() }),
  ("image-contact-sheet", .pink, {
    shape(rect(92, 112, 328, 288, 36))
    for r in 0..<2 {
      for c in 0..<3 {
        fill(rect(124 + CGFloat(c) * 92, 148 + CGFloat(r) * 116, 76, 96, 14), P.withAlphaComponent(r == 0 && c == 0 ? 1 : 0.55))
      }
    }
  }),
  ("image-info", .pink, { frame(104, 112); badge(.label("i")) }),
  ("image-palette", .pink, {
    shape(circle(200, 214, 90))
    fill(circle(312, 214, 90), T)
    shape(circle(312, 214, 90))
    fill(circle(256, 312, 90), T)
    fill(circle(256, 312, 90), P)
  }),
  // Media Toolkit: video and audio
  ("video-compress", .pink, { film(100, 116); badge(.shrink) }),
  ("video-mute", .pink, {
    shape(rounded([(104, 200), (176, 200), (268, 120), (268, 392), (176, 312), (104, 312)], 20))
    stroke(line([(316, 210), (408, 302)]), P, 26)
    stroke(line([(408, 210), (316, 302)]), P, 26)
  }),
  ("media-trim", .pink, { timeline(split: false) }),
  ("media-split", .pink, { timeline(split: true) }),
  ("video-frames", .pink, { film(100, 116); badge(.image) }),
  ("video-info", .pink, { film(100, 116); badge(.label("i")) }),
  ("audio-info", .pink, { note(-30, 0); badge(.label("i")) }),
  ("audio-bitrate", .pink, { note(-30, 0); badge(.shrink) }),
  ("audio-artwork", .pink, {
    shape(rect(104, 104, 260, 260, 34))
    fill(circle(234, 234, 72), P.withAlphaComponent(0.6))
    fill(circle(234, 234, 20), T)
    badge(.arrowUpRight)
  }),
  ("audio-normalize", .pink, {
    bars([120, 200, 160, 220, 140, 180, 120])
    stroke(line([(84, 140), (428, 140)]), P.withAlphaComponent(0.5), 12)
    stroke(line([(84, 372), (428, 372)]), P.withAlphaComponent(0.5), 12)
  }),
  ("audio-waveform", .pink, { bars([80, 180, 280, 140, 240, 120, 60]) }),
  ("audio-tags", .pink, { note(-30, 0); badge(.pencil) }),
  ("video-fps", .pink, {
    let arc = NSBezierPath()
    arc.appendArc(withCenter: NSPoint(x: 256, y: 300), radius: 150, startAngle: 180, endAngle: 360, clockwise: false)
    stroke(arc, P, 36)
    stroke(line([(256, 300), (346, 196)]), P, 28)
    fill(circle(256, 300, 30), P)
    text("fps", 256, 384, 64, .heavy)
  }),
  ("media-merge", .pink, {
    film(92, 96, 220, 160)
    fill(rect(200, 256, 220, 160, 30), T)
    film(200, 256, 220, 160)
  }),
  ("media-preset", .pink, {
    let b = rounded([(150, 96), (362, 96), (362, 416), (256, 340), (150, 416)], 24)
    shape(b)
    badge(.play, 364, 364, 70)
  }),

  // Security & Privacy
  ("secure-share", .indigo, { shield(); badge(.arrowUpRight) }),
  ("encrypt-image", .indigo, { disk(); badge(.lock) }),
  ("open-encrypted", .indigo, { disk(); badge(.unlock) }),
  ("permissions", .indigo, {
    stroke(circle(196, 196, 76), P, 34)
    fill(circle(196, 196, 76), F)
    stroke(line([(250, 250), (392, 392)]), P, 34)
    stroke(line([(340, 340), (304, 376)]), P, 30)
    stroke(line([(380, 380), (350, 410)]), P, 30)
  }),
  ("verify", .indigo, { shield(); badge(.check) }),
  ("privacy-report", .indigo, { eye() }),
  ("scan-secrets", .indigo, {
    shape(rect(96, 150, 260, 140, 36))
    for i in 0..<3 { text("*", 154 + CGFloat(i) * 72, 236, 110, .heavy) }
    badge(.search)
  }),
  ("scan-personal", .indigo, {
    shape(circle(226, 182, 74))
    shape(rounded([(110, 410), (110, 338), (150, 290), (302, 290), (342, 338), (342, 410)], 40))
    badge(.search)
  }),
  ("remove-metadata", .indigo, {
    let eraser = rounded([(110, 300), (270, 140), (402, 272), (282, 392), (190, 392)], 26)
    shape(eraser)
    fill(rounded([(110, 300), (190, 220), (322, 352), (282, 392), (190, 392)], 24), P)
    stroke(line([(110, 420), (420, 420)]), P.withAlphaComponent(0.55), 18)
  }),
  ("redact", .indigo, {
    doc(132, 96, lines: false)
    fill(rect(166, 196, 128, 32, 8), P)
    stroke(line([(166, 262), (300, 262)]), P.withAlphaComponent(0.55), 18)
    fill(rect(166, 296, 90, 32, 8), P)
  }),
  ("code-signature", .indigo, {
    var pts: [(CGFloat, CGFloat)] = []
    for i in 0..<24 {
      let a = CGFloat(i) * .pi / 12
      let r: CGFloat = i % 2 == 0 ? 150 : 130
      pts.append((256 + cos(a) * r, 236 + sin(a) * r))
    }
    shape(rounded(pts, 10))
    stroke(line([(196, 240), (240, 284), (320, 196)]), P, 30)
  }),
]

// MARK: Rendering

func render(_ draw: Draw, accent: Accent, isDark: Bool) -> NSBitmapImageRep {
  dark = isDark
  setAccent(accent)
  let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: Int(S), pixelsHigh: Int(S), bitsPerSample: 8, samplesPerPixel: 4,
    hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  let ctx = NSGraphicsContext(bitmapImageRep: rep)!
  let cg = ctx.cgContext
  cg.translateBy(x: 0, y: S)
  cg.scaleBy(x: 1, y: -1)
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(cgContext: cg, flipped: true)

  // Tile: flat fill with a hairline edge so it reads on any background.
  let tile = rect(24, 24, S - 48, S - 48, 112)
  T.setFill()
  tile.fill()
  tile.lineWidth = 4
  (isDark ? NSColor.white.withAlphaComponent(0.14) : NSColor.black.withAlphaComponent(0.10)).setStroke()
  tile.stroke()

  draw()
  NSGraphicsContext.restoreGraphicsState()
  return rep
}

func save(_ rep: NSBitmapImageRep, _ path: String) {
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "assets"
let wantSheet = CommandLine.arguments.count > 2 && CommandLine.arguments[2] == "sheet"
try? FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)

var rendered: [(String, NSBitmapImageRep, NSBitmapImageRep)] = []
for (name, accent, draw) in icons {
  let light = render(draw, accent: accent, isDark: false)
  let darkRep = render(draw, accent: accent, isDark: true)
  save(light, "\(out)/\(name).png")
  save(darkRep, "\(out)/\(name)@dark.png")
  rendered.append((name, light, darkRep))
}

let toolsOut = "\(out)/tools"
try? FileManager.default.createDirectory(atPath: toolsOut, withIntermediateDirectories: true)
for (name, accent, draw) in toolIcons {
  let light = render(draw, accent: accent, isDark: false)
  let darkRep = render(draw, accent: accent, isDark: true)
  save(light, "\(toolsOut)/\(name).png")
  save(darkRep, "\(toolsOut)/\(name)@dark.png")
  rendered.append((name, light, darkRep))
}

if wantSheet {
  // Contact sheet: dark row on a Raycast-dark background, light row on a light background.
  let cols = 9, cell: CGFloat = 128, pad: CGFloat = 16
  let rows = Int(ceil(Double(rendered.count) / Double(cols)))
  let w = CGFloat(cols) * (cell + pad) + pad
  let h = CGFloat(rows) * (cell + pad) * 2 + pad * 3
  let sheet = NSImage(size: NSSize(width: w, height: h))
  sheet.lockFocus()
  rgb(0x161618).setFill()
  NSRect(x: 0, y: h / 2, width: w, height: h / 2).fill()
  rgb(0xF2F2F7).setFill()
  NSRect(x: 0, y: 0, width: w, height: h / 2).fill()
  for (i, item) in rendered.enumerated() {
    let c = CGFloat(i % cols), r = CGFloat(i / cols)
    let x = pad + c * (cell + pad)
    let yDark = h - pad - (r + 1) * (cell + pad) + pad
    let yLight = h / 2 - pad - (r + 1) * (cell + pad) + pad
    NSImage(cgImage: item.2.cgImage!, size: NSSize(width: cell, height: cell)).draw(in: NSRect(x: x, y: yDark, width: cell, height: cell))
    NSImage(cgImage: item.1.cgImage!, size: NSSize(width: cell, height: cell)).draw(in: NSRect(x: x, y: yLight, width: cell, height: cell))
  }
  sheet.unlockFocus()
  let tiff = sheet.tiffRepresentation!
  save(NSBitmapImageRep(data: tiff)!, "\(out)/_sheet.png")
}
print("Rendered \(rendered.count) icons × 2 into \(out) (\(toolIcons.count) in \(toolsOut))")
