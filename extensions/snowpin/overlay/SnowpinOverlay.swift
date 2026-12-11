// Snowpin desktop overlay: snow, lights, Santa, gifts, fireworks and snowmen over the whole macOS desktop.
// Transparent, click-through windows (one per display) drawn with Core Animation.
//   snowpin-overlay run <settings.json> [assetsDir]   start the overlay
//   snowpin-overlay send <command>                    reload | santa | fireworks | confetti | surprise | clear | quit
import Cocoa
import QuartzCore

let NOTE = Notification.Name("com.snowpin.overlay")
let argv = CommandLine.arguments
if argv.count >= 3, argv[1] == "send" {
    DistributedNotificationCenter.default().postNotificationName(NOTE, object: argv[2], userInfo: nil, deliverImmediately: true)
    exit(0)
}
guard argv.count >= 3, argv[1] == "run" else {
    FileHandle.standardError.write("usage: snowpin-overlay run <settings.json> [assetsDir] | send <command>\n".data(using: .utf8)!)
    exit(2)
}
let settingsPath = argv[2]
let assetsDir = argv.count > 3 ? argv[3] : ""

// MARK: - Settings (written by the Raycast extension)

var cfg: [String: Any] = [:]
func loadSettings() {
    if let data = FileManager.default.contents(atPath: settingsPath),
       let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] { cfg = o }
}
func B(_ k: String, _ d: Bool) -> Bool { cfg[k] as? Bool ?? d }
func S(_ k: String, _ d: String) -> String { cfg[k] as? String ?? d }
func saveSnowmen(_ list: [[String: Any]]) {
    loadSettings()
    cfg["snowmen"] = list
    if let data = try? JSONSerialization.data(withJSONObject: cfg, options: [.prettyPrinted]) {
        try? data.write(to: URL(fileURLWithPath: settingsPath), options: .atomic)
    }
}
var reduceMotion: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }

// MARK: - Images

let rgb = CGColorSpaceCreateDeviceRGB()
func makeImage(_ w: Int, _ h: Int? = nil, _ draw: (CGContext) -> Void) -> CGImage {
    let ctx = CGContext(data: nil, width: w, height: h ?? w, bitsPerComponent: 8, bytesPerRow: 0, space: rgb,
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    draw(ctx)
    return ctx.makeImage()!
}
func color(_ hex: String, _ a: CGFloat = 1) -> CGColor {
    var v: UInt64 = 0
    Scanner(string: hex.replacingOccurrences(of: "#", with: "")).scanHexInt64(&v)
    return CGColor(red: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: a)
}
func hsl(_ h: Double, _ s: Double = 1, _ l: Double = 0.6) -> CGColor {
    let c = NSColor(hue: CGFloat(h.truncatingRemainder(dividingBy: 360) / 360), saturation: CGFloat(s), brightness: CGFloat(min(1, l + 0.35)), alpha: 1)
    return c.cgColor
}
// Soft round flake with a faint blue-grey rim so it also shows on white windows.
let dotImg = makeImage(64) { c in
    let mid = CGPoint(x: 32, y: 32)
    let rim = CGGradient(colorsSpace: rgb, colors: [color("#7890aa", 0.3), color("#7890aa", 0)] as CFArray, locations: [0, 1])!
    c.drawRadialGradient(rim, startCenter: mid, startRadius: 14, endCenter: mid, endRadius: 26, options: [])
    let g = CGGradient(colorsSpace: rgb, colors: [color("#ffffff"), color("#ffffff"), color("#ffffff", 0.6), color("#ffffff", 0)] as CFArray, locations: [0, 0.55, 0.8, 1])!
    c.drawRadialGradient(g, startCenter: mid, startRadius: 0, endCenter: mid, endRadius: 20, options: [])
}
let crystalImg = makeImage(96) { c in
    c.translateBy(x: 48, y: 48)
    c.setStrokeColor(color("#ffffff")); c.setLineWidth(4); c.setLineCap(.round)
    c.setShadow(offset: .zero, blur: 4, color: color("#9fc4ff", 0.9))
    for _ in 0..<6 {
        c.rotate(by: .pi / 3)
        c.move(to: .zero); c.addLine(to: CGPoint(x: 0, y: 40))
        for (p, l) in [(16.0, 10.0), (27.0, 7.0)] {
            c.move(to: CGPoint(x: 0, y: p)); c.addLine(to: CGPoint(x: -l, y: p + l))
            c.move(to: CGPoint(x: 0, y: p)); c.addLine(to: CGPoint(x: l, y: p + l))
        }
    }
    c.strokePath()
}
let glintImg = makeImage(64) { c in
    let mid = CGPoint(x: 32, y: 32)
    let g = CGGradient(colorsSpace: rgb, colors: [color("#ffffff"), color("#ffffff", 0)] as CFArray, locations: [0, 1])!
    c.drawRadialGradient(g, startCenter: mid, startRadius: 0, endCenter: mid, endRadius: 18, options: [])
    c.setFillColor(color("#ffffff"))
    c.move(to: CGPoint(x: 2, y: 32)); c.addLine(to: CGPoint(x: 32, y: 28)); c.addLine(to: CGPoint(x: 62, y: 32)); c.addLine(to: CGPoint(x: 32, y: 36)); c.fillPath()
    c.move(to: CGPoint(x: 32, y: 2)); c.addLine(to: CGPoint(x: 36, y: 32)); c.addLine(to: CGPoint(x: 32, y: 62)); c.addLine(to: CGPoint(x: 28, y: 32)); c.fillPath()
}
let confettiImg = makeImage(16, 8) { c in c.setFillColor(color("#ffffff")); c.fill(CGRect(x: 0, y: 0, width: 16, height: 8)) }
func giftImg(_ body: String, _ ribbon: String) -> CGImage {
    makeImage(80) { c in
        c.translateBy(x: 0, y: 80); c.scaleBy(x: 1, y: -1) // draw top-down
        c.setFillColor(color(body)); c.setStrokeColor(color("#000000", 0.25)); c.setLineWidth(2)
        let box = CGRect(x: 8, y: 30, width: 64, height: 46), lid = CGRect(x: 4, y: 20, width: 72, height: 16)
        c.addPath(CGPath(roundedRect: box, cornerWidth: 4, cornerHeight: 4, transform: nil)); c.drawPath(using: .fillStroke)
        c.addPath(CGPath(roundedRect: lid, cornerWidth: 4, cornerHeight: 4, transform: nil)); c.drawPath(using: .fillStroke)
        c.setFillColor(color(ribbon)); c.fill(CGRect(x: 34, y: 20, width: 12, height: 56))
        c.addEllipse(in: CGRect(x: 18, y: 4, width: 22, height: 16)); c.addEllipse(in: CGRect(x: 40, y: 4, width: 22, height: 16)); c.fillPath()
    }
}
let gifts = [giftImg("#d62839", "#ffd23b"), giftImg("#1f8a4c", "#ffffff"), giftImg("#2a6fdb", "#ffd23b"), giftImg("#7b3fbf", "#7fe0c2")]
func asset(_ name: String) -> CGImage? {
    guard !assetsDir.isEmpty, let img = NSImage(contentsOfFile: (assetsDir as NSString).appendingPathComponent(name)) else { return nil }
    return img.cgImage(forProposedRect: nil, context: nil, hints: nil)
}
let santaImg = asset("santa.png")
let snowmanImgs = (0..<6).compactMap { asset("snowman-\($0).png") }

let JOKES = [
    "What do snowmen eat for breakfast? Frosted flakes!",
    "Why was the Christmas tree bad at knitting? It kept dropping its needles.",
    "What do you call a snowman in July? A puddle.",
    "What kind of music do elves like best? Wrap music!",
    "What do you get if you cross a bell with a skunk? Jingle smells.",
    "What kind of photos do elves take? Elfies!",
    "How do snowmen get around? They ride an icicle.",
    "Why are Christmas trees so fond of the past? Because the present is beneath them.",
]

// MARK: - Light patterns (same as the Chrome extension)

let PAL8 = ["#ff3b3b", "#2ecc71", "#3b8bff", "#ffd23b", "#ff8c1a", "#c86bff", "#ffffff", "#ff6fb5"]
let CLASSIC = ["#ff3b3b", "#2ecc71", "#3b8bff", "#ffd23b", "#ff8c1a"]
let ICY = ["#bfe9ff", "#7fd3ff", "#ffffff", "#9bb8ff"]
func bulbState(_ p: String, _ i: Int, _ t: Double, _ rm: Bool) -> (CGColor, Double) {
    let r = rm ? 0.5 : Double.random(in: 0...1)
    let d = Double(i)
    switch p {
    case "warm": return (color("#ffd59a"), 0.75 + 0.25 * (rm ? 1 : sin(t * 1.3 + d * 2.1)))
    case "chasing": return (color(CLASSIC[i % 5]), ((i - Int(t * 5)) % 3 + 3) % 3 == 0 ? 1 : 0.25)
    case "rainbow": return (hsl(((d * 24 - t * 90).truncatingRemainder(dividingBy: 360) + 360)), 1)
    case "candy": return (color((i + Int(t)) % 2 == 1 ? "#ff2a3d" : "#ffffff"), 1)
    case "icy": return (color(ICY[i % 4]), 0.6 + 0.4 * sin(t * 3 + d * 1.7))
    case "firelight": return (hsl(15 + r * 25, 1, 0.5 + r * 0.1), 0.55 + r * 0.45)
    case "golden": return (color("#ffcc33"), 0.55 + 0.45 * sin(t * 2 - d * 0.5))
    case "party": return (color(PAL8[rm ? i % 8 : Int.random(in: 0..<8)]), rm ? 1 : (Double.random(in: 0...1) < 0.7 ? 1 : 0.2))
    case "starry": return (color("#fffbe6"), rm ? 0.8 : (Double.random(in: 0...1) < 0.12 ? 1 : 0.3))
    default: return (color(CLASSIC[i % 5]), 0.8 + 0.2 * sin(t * 2 + d))
    }
}

// MARK: - Window

final class OverlayView: NSView {
    weak var overlay: Overlay?
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) {
        let p = convert(event.locationInWindow, from: nil)
        overlay?.click(CGPoint(x: p.x, y: bounds.height - p.y))
    }
}

final class Overlay {
    let screen: NSScreen, isMain: Bool
    let window: NSPanel
    let root = CALayer()
    var W: CGFloat { root.bounds.width }
    var H: CGFloat { root.bounds.height }
    var snow: CAEmitterLayer?
    let lightsLayer = CALayer()
    var bulbs: [CALayer] = []
    let pile = CAShapeLayer()
    let snowmenLayer = CALayer()
    let vignette = CAGradientLayer()
    var pileLevel: CGFloat = 0.15
    var santa: CALayer?
    var giftLayers: [(layer: CALayer, landed: Bool, born: Date)] = []
    // Distance from the top to the bottom of the menu bar, and from the top to the top of the Dock.
    var topInset: CGFloat { screen.frame.maxY - screen.visibleFrame.maxY }
    var groundY: CGFloat { screen.frame.height - (screen.visibleFrame.minY - screen.frame.minY) }

    init(screen: NSScreen, isMain: Bool) {
        self.screen = screen; self.isMain = isMain
        window = NSPanel(contentRect: screen.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = false
        window.level = .statusBar
        window.ignoresMouseEvents = true
        window.hidesOnDeactivate = false
        // On every Space and over full-screen apps too.
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
        let view = OverlayView(frame: NSRect(origin: .zero, size: screen.frame.size))
        view.wantsLayer = true
        view.overlay = self
        window.contentView = view
        root.frame = view.bounds
        root.isGeometryFlipped = true // y grows downward, like the web version
        view.layer!.addSublayer(root)
        vignette.type = .radial
        vignette.colors = [color("#d2e6fa", 0), color("#d2e6fa", 0), color("#e6f2ff", 0.12)]
        vignette.locations = [0, 0.85, 1]
        vignette.startPoint = CGPoint(x: 0.5, y: 0.5); vignette.endPoint = CGPoint(x: 1, y: 1)
        for l in [vignette, snowmenLayer, lightsLayer] as [CALayer] { l.frame = root.bounds; root.addSublayer(l) }
        pile.frame = root.bounds
        pile.fillColor = color("#ffffff", 0.97)
        pile.shadowColor = color("#5a82aa"); pile.shadowOpacity = 0.35; pile.shadowRadius = 2; pile.shadowOffset = CGSize(width: 0, height: 1)
        root.insertSublayer(pile, below: snowmenLayer)
        window.orderFrontRegardless()
        apply()
    }

    func close() { window.orderOut(nil); window.close() }

    func apply() {
        CATransaction.begin(); CATransaction.setDisableActions(true)
        vignette.isHidden = !B("vignette", false)
        buildSnow()
        buildLights()
        pile.isHidden = !B("pile", true) || !B("snow", true)
        drawPile()
        buildSnowmen()
        CATransaction.commit()
    }

    // MARK: Snow
    func buildSnow() {
        snow?.removeFromSuperlayer(); snow = nil
        let style = App.shared.styleOverride ?? S("style", "classic")
        guard B("snow", true) || App.shared.styleOverride != nil else { return }
        let densities: [String: Double] = ["light": 2.5, "normal": 6.0, "heavy": 13.0]
        let speeds: [String: Double] = ["slow": 0.6, "normal": 1.0, "fast": 1.7]
        let sizes: [String: Double] = ["small": 0.7, "normal": 1.0, "large": 1.5]
        var density: Double = densities[S("intensity", "normal")] ?? 6
        if reduceMotion { density *= 0.3 }
        if App.shared.styleOverride == "blizzard" { density *= 2 }
        let speed: Double = speeds[S("speed", "normal")] ?? 1
        let size: Double = sizes[S("size", "normal")] ?? 1
        let blizz = style == "blizzard"
        let widthK: Double = Double(W) / 1000
        let rate = Float(density * widthK * speed * (blizz ? 1.5 : 1))
        let v = CGFloat(45 * speed * (blizz ? 3 : 1))
        let life = Float(H / (v * 0.7) + 2)
        func cell(_ img: CGImage, _ r: Float, _ scale: CGFloat, _ range: CGFloat, tint: CGColor? = nil) -> CAEmitterCell {
            let c = CAEmitterCell()
            c.contents = img; c.birthRate = r; c.lifetime = life
            c.velocity = v; c.velocityRange = v * 0.45
            c.emissionLongitude = .pi / 2; c.emissionRange = blizz ? 0.15 : 0.35
            c.yAcceleration = 4; c.xAcceleration = blizz ? 140 : 3
            c.scale = scale * CGFloat(size); c.scaleRange = range * CGFloat(size)
            c.alphaRange = 0.1
            c.spinRange = 1.2
            if let t = tint { c.color = t }
            return c
        }
        var cells: [CAEmitterCell]
        switch style {
        case "fluffy": cells = [cell(dotImg, rate * 0.7, 0.26, 0.08)]
        case "crystal": cells = [cell(crystalImg, rate * 0.8, 0.13, 0.05)]
        case "golden": cells = [cell(dotImg, rate * 0.7, 0.1, 0.05, tint: color("#ffd25a")), cell(glintImg, rate * 0.3, 0.22, 0.08, tint: color("#ffe58a"))]
        case "blizzard": cells = [cell(dotImg, rate, 0.09, 0.03)]
        case "rainbow": cells = stride(from: 0.0, to: 360.0, by: 60.0).map { cell(glintImg, rate / 6, 0.18, 0.06, tint: hsl($0, 1, 0.55)) }
        default:
            let tint = S("color", "#ffffff")
            cells = [cell(dotImg, rate, 0.13, 0.05, tint: tint == "#ffffff" ? nil : color(tint))]
        }
        let e = CAEmitterLayer()
        e.frame = root.bounds
        e.emitterShape = .line
        e.emitterPosition = CGPoint(x: blizz ? W * 0.3 : W / 2, y: -20)
        e.emitterSize = CGSize(width: blizz ? W * 1.6 : W * 1.1, height: 1)
        e.emitterCells = cells
        e.beginTime = CACurrentMediaTime() - Double(life) // start with the screen already full of snow
        root.insertSublayer(e, below: pile)
        snow = e
    }

    // MARK: Snow pile on top of the Dock
    func drawPile() {
        let maxH: CGFloat = 26, g = groundY, step: CGFloat = 6
        let path = CGMutablePath()
        path.move(to: CGPoint(x: 0, y: g))
        var x: CGFloat = 0
        while x <= W + step {
            let n = 0.6 + 0.25 * sin(x * 0.011) + 0.15 * sin(x * 0.037 + 1)
            path.addLine(to: CGPoint(x: x, y: g - maxH * pileLevel * n))
            x += step
        }
        path.addLine(to: CGPoint(x: W, y: g)); path.closeSubpath()
        pile.path = path
    }
    func pileHeight(at x: CGFloat) -> CGFloat { 26 * pileLevel * (0.6 + 0.25 * sin(x * 0.011) + 0.15 * sin(x * 0.037 + 1)) }

    // MARK: Snowmen
    func buildSnowmen() {
        snowmenLayer.sublayers?.forEach { $0.removeFromSuperlayer() }
        guard isMain, !snowmanImgs.isEmpty else { return }
        for m in (cfg["snowmen"] as? [[String: Any]] ?? []) {
            guard let fx = m["x"] as? Double, let v = m["v"] as? Int else { continue }
            let img = snowmanImgs[abs(v) % snowmanImgs.count]
            let h: CGFloat = 120, w = h * CGFloat(img.width) / CGFloat(img.height)
            let x = CGFloat(fx) * W
            let l = CALayer()
            l.contents = img
            l.frame = CGRect(x: x - w * 0.4, y: groundY - h - pileHeight(at: x) * 0.4 + 4, width: w, height: h)
            snowmenLayer.addSublayer(l)
        }
    }

    // MARK: Lights
    func buildLights() {
        lightsLayer.sublayers?.forEach { $0.removeFromSuperlayer() }
        bulbs = []
        guard B("lights", true) || App.shared.partyUntil > Date() else { return }
        let n = max(6, Int(W / 95)), sp = W / CGFloat(n), segW = sp * 4, y0 = topInset + 1, cy = topInset + 30
        let wire = CAShapeLayer()
        let path = CGMutablePath()
        path.move(to: CGPoint(x: 0, y: y0))
        var x: CGFloat = 0
        while x < W + segW { path.addQuadCurve(to: CGPoint(x: x + segW, y: y0), control: CGPoint(x: x + segW / 2, y: cy)); x += segW }
        wire.path = path; wire.strokeColor = color("#5d6b60", 0.7); wire.fillColor = nil; wire.lineWidth = 1
        lightsLayer.addSublayer(wire)
        for i in 0..<n {
            let bx = (CGFloat(i) + 0.5) * sp, t = bx.truncatingRemainder(dividingBy: segW) / segW
            let by = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y0
            let slope = 2 * (1 - t) * (cy - y0) - 2 * t * (cy - y0)
            let b = CALayer()
            let bw: CGFloat = 7, bh: CGFloat = 11
            b.bounds = CGRect(x: 0, y: 0, width: bw, height: bh)
            b.anchorPoint = CGPoint(x: 0.5, y: 0)
            b.position = CGPoint(x: bx, y: by + 4)
            b.shadowOffset = .zero; b.shadowRadius = 2; b.shadowOpacity = 0.3 // small soft glow, no halo
            // Teardrop glass bulb (narrow at the socket, round at the bottom); root geometry is flipped, so y grows downward.
            let drop = CGMutablePath()
            drop.move(to: CGPoint(x: bw * 0.3, y: 0))
            drop.addLine(to: CGPoint(x: bw * 0.7, y: 0))
            drop.addCurve(to: CGPoint(x: bw, y: bh * 0.62), control1: CGPoint(x: bw * 0.78, y: bh * 0.2), control2: CGPoint(x: bw, y: bh * 0.38))
            drop.addArc(center: CGPoint(x: bw / 2, y: bh * 0.62), radius: bw / 2, startAngle: 0, endAngle: .pi, clockwise: false)
            drop.addCurve(to: CGPoint(x: bw * 0.3, y: 0), control1: CGPoint(x: 0, y: bh * 0.38), control2: CGPoint(x: bw * 0.22, y: bh * 0.2))
            drop.closeSubpath()
            b.shadowPath = drop
            let mask = CAShapeLayer(); mask.path = drop
            let body = CALayer(); body.frame = b.bounds; body.mask = mask
            body.name = "body"
            // glass shading over the colour: soft highlight top-left, deeper tone at the bottom
            let glass = CAGradientLayer(); glass.frame = b.bounds
            glass.colors = [color("#ffffff", 0.3), color("#ffffff", 0), color("#000000", 0.25)]
            glass.locations = [0, 0.45, 1]
            glass.startPoint = CGPoint(x: 0.2, y: 0); glass.endPoint = CGPoint(x: 0.8, y: 1)
            body.addSublayer(glass)
                        b.addSublayer(body)
            let cap = CAGradientLayer(); cap.frame = CGRect(x: bw * 0.2, y: -3.5, width: bw * 0.6, height: 4); cap.cornerRadius = 1.2
            cap.colors = [color("#5b665c"), color("#2b332c")]; cap.startPoint = CGPoint(x: 0, y: 0.5); cap.endPoint = CGPoint(x: 1, y: 0.5)
            b.addSublayer(cap)
            b.setAffineTransform(CGAffineTransform(rotationAngle: atan2(slope, segW) * 0.6))
            lightsLayer.addSublayer(b)
            bulbs.append(b)
        }
        tickLights(0)
    }
    func tickLights(_ t: Double) {
        guard !bulbs.isEmpty else { return }
        let p = App.shared.partyUntil > Date() ? "party" : S("pattern", "classic")
        let rm = reduceMotion
        CATransaction.begin(); CATransaction.setAnimationDuration(0.12)
        for (i, b) in bulbs.enumerated() {
            let (c, k) = bulbState(p, i, rm ? 0 : t, rm)
            b.sublayers?.first(where: { $0.name == "body" })?.backgroundColor = c
            b.opacity = Float(0.5 + 0.35 * k)
            b.shadowColor = c
        }
        CATransaction.commit()
    }

    // MARK: Santa and gifts
    func flySanta() {
        guard santa == nil, let img = santaImg else { return }
        // Outer layer moves and tilts; inner layer holds the picture, mirrored so the reindeer always lead.
        let l = CALayer()
        l.bounds = CGRect(x: 0, y: 0, width: 300, height: 110)
        let dir: CGFloat = Bool.random() ? 1 : -1
        let pic = CALayer()
        pic.contents = img
        pic.frame = l.bounds
        if dir < 0 { pic.transform = CATransform3DMakeScale(-1, 1, 1) }
        l.addSublayer(pic)
        let y0 = topInset + 70 + CGFloat.random(in: 0...min(180, H * 0.2))
        let kind = ["wave", "dive", "climb", "loop", "zigzag", "diagonal"].randomElement()!
        var pts: [CGPoint] = []
        for k in 0...240 {
            let p = CGFloat(k) / 240
            var x = dir > 0 ? -160 + p * (W + 320) : W + 160 - p * (W + 320)
            var y: CGFloat
            switch kind {
            case "dive": y = y0 + sin(p * .pi) * H * 0.38
            case "climb": y = y0 + H * 0.35 - sin(p * .pi) * H * 0.3
            case "zigzag": y = y0 + sin(p * .pi * 7) * 45
            case "diagonal": y = topInset - 60 + p * H * 0.6
            default: y = y0 + sin(p * .pi * 3) * 22
            }
            if kind == "loop" && p > 0.4 && p < 0.6 {
                let ang = (p - 0.4) / 0.2 * .pi * 2
                x -= dir * sin(ang) * 130; y -= (1 - cos(ang)) * 80
            }
            pts.append(CGPoint(x: x, y: y))
        }
        // Constant speed along the path: key times by distance travelled.
        var dist: [CGFloat] = [0]
        for i in 1..<pts.count { dist.append(dist[i - 1] + hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)) }
        let times = dist.map { NSNumber(value: Double($0 / dist.last!)) }
        // Tilt follows the path (nose down when diving). Root is y-down, so a positive angle turns clockwise.
        var angles: [CGFloat] = []
        var prev: CGFloat = 0
        for i in 0..<pts.count {
            let j = min(i + 1, pts.count - 1), h = max(i - 1, 0)
            let dx = (pts[j].x - pts[h].x) * dir, dy = pts[j].y - pts[h].y
            var ang = atan2(dy, dx) * dir
            if kind != "loop" { ang = max(-0.45, min(0.45, ang)) }
            while ang - prev > .pi { ang -= 2 * .pi }  // unwrap so the loop turns smoothly, no spin-back
            while ang - prev < -.pi { ang += 2 * .pi }
            angles.append(ang); prev = ang
        }
        let dur = Double(W + 320) / (230 * Double.random(in: 0.75...1.35)) * Double(dist.last! / (W + 320))
        let move = CAKeyframeAnimation(keyPath: "position")
        move.values = pts.map { NSValue(point: $0) }; move.keyTimes = times
        let tilt = CAKeyframeAnimation(keyPath: "transform.rotation.z")
        tilt.values = angles.map { NSNumber(value: Double($0)) }; tilt.keyTimes = times
        let fly = CAAnimationGroup()
        fly.animations = [move, tilt]; fly.duration = dur
        l.position = CGPoint(x: -1000, y: -1000)
        root.addSublayer(l)
        CATransaction.begin()
        CATransaction.setCompletionBlock { [weak self] in l.removeFromSuperlayer(); self?.santa = nil }
        l.add(fly, forKey: "fly")
        CATransaction.commit()
        santa = l
    }
    func dropGift(at p: CGPoint) {
        guard giftLayers.count < 5 else { return }
        let l = CALayer()
        l.contents = gifts.randomElement()!
        l.bounds = CGRect(x: 0, y: 0, width: 40, height: 40)
        let g = groundY - pileHeight(at: p.x) * 0.7 - 20
        l.position = CGPoint(x: p.x, y: g)
        let a = CAKeyframeAnimation(keyPath: "position.y")
        a.values = [p.y, g, g - 18, g]
        a.keyTimes = [0, 0.7, 0.85, 1]
        a.timingFunctions = [CAMediaTimingFunction(name: .easeIn), CAMediaTimingFunction(name: .easeOut), CAMediaTimingFunction(name: .easeIn)]
        a.duration = min(2, 0.5 + Double(g - p.y) / 700)
        l.add(a, forKey: "drop")
        root.addSublayer(l)
        giftLayers.append((l, true, Date()))
    }
    func openGift(_ i: Int) {
        let g = giftLayers.remove(at: i).layer
        let p = g.position
        CATransaction.begin()
        CATransaction.setAnimationDuration(0.35)
        CATransaction.setCompletionBlock { g.removeFromSuperlayer() }
        g.opacity = 0; g.transform = CATransform3DMakeScale(1.8, 1.8, 1)
        CATransaction.commit()
        App.shared.surprise(from: self, at: p)
    }

    // Is the pointer over something clickable? Then this window takes clicks; otherwise they pass through.
    func interactive(at p: CGPoint) -> Bool {
        if let s = santa?.presentation(), s.frame.insetBy(dx: 20, dy: 10).contains(p) { return true }
        return giftLayers.contains { $0.layer.frame.insetBy(dx: -6, dy: -6).contains(p) }
    }
    func click(_ p: CGPoint) {
        if let i = giftLayers.firstIndex(where: { $0.layer.frame.insetBy(dx: -6, dy: -6).contains(p) }) { openGift(i); return }
        if let s = santa?.presentation(), s.frame.contains(p) { dropGift(at: CGPoint(x: p.x, y: s.frame.midY + 30)) }
    }

    // MARK: Effects
    func burst(at p: CGPoint, tint: CGColor) {
        let e = CAEmitterLayer()
        e.frame = root.bounds; e.emitterPosition = p; e.emitterShape = .point
        let c = CAEmitterCell()
        c.contents = dotImg; c.color = tint
        c.birthRate = 900; c.lifetime = 1.6; c.lifetimeRange = 0.5
        c.velocity = 170; c.velocityRange = 70; c.emissionRange = .pi * 2
        c.yAcceleration = 110; c.alphaSpeed = -0.6; c.scale = 0.08; c.scaleSpeed = -0.02
        e.emitterCells = [c]
        e.beginTime = CACurrentMediaTime()
        root.addSublayer(e)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) { e.birthRate = 0 }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { e.removeFromSuperlayer() }
    }
    func fireworks(count: Int = 9, over seconds: Double = 4) {
        let tints = ["#ff4d4d", "#ffd23b", "#4dd96b", "#4da3ff", "#c86bff", "#ff8c1a", "#ffffff"]
        for _ in 0..<count {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double.random(in: 0...seconds)) { [weak self] in
                guard let self else { return }
                let x = self.W * CGFloat.random(in: 0.15...0.85), y = self.H * CGFloat.random(in: 0.12...0.45)
                let rocket = CALayer()
                rocket.bounds = CGRect(x: 0, y: 0, width: 4, height: 10); rocket.cornerRadius = 2
                rocket.backgroundColor = color("#ffe9b0"); rocket.position = CGPoint(x: x, y: y)
                let a = CABasicAnimation(keyPath: "position.y")
                a.fromValue = self.groundY; a.toValue = y; a.duration = 0.7
                a.timingFunction = CAMediaTimingFunction(name: .easeOut)
                self.root.addSublayer(rocket)
                CATransaction.begin()
                CATransaction.setCompletionBlock { rocket.removeFromSuperlayer(); self.burst(at: CGPoint(x: x, y: y), tint: color(tints.randomElement()!)) }
                rocket.add(a, forKey: "up")
                CATransaction.commit()
            }
        }
    }
    func confetti() {
        let e = CAEmitterLayer()
        e.frame = root.bounds; e.emitterShape = .line
        e.emitterPosition = CGPoint(x: W / 2, y: -10); e.emitterSize = CGSize(width: W, height: 1)
        e.emitterCells = ["#e3253b", "#1f8a4c", "#ffd23b", "#2a6fdb", "#ff7eb6", "#ffffff"].map { hex in
            let c = CAEmitterCell()
            c.contents = confettiImg; c.color = color(hex)
            c.birthRate = Float(W / 60); c.lifetime = 7
            c.velocity = 150; c.velocityRange = 60; c.emissionLongitude = .pi / 2; c.emissionRange = 0.5
            c.yAcceleration = 60; c.spin = 3; c.spinRange = 6; c.scale = 0.6; c.scaleRange = 0.3
            return c
        }
        e.beginTime = CACurrentMediaTime()
        root.addSublayer(e)
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { e.birthRate = 0 }
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { e.removeFromSuperlayer() }
    }
    func bubble(_ text: String, at p: CGPoint) {
        let t = CATextLayer()
        t.string = text; t.isWrapped = true; t.alignmentMode = .center
        t.font = NSFont.systemFont(ofSize: 15, weight: .medium); t.fontSize = 15
        t.foregroundColor = color("#ffffff"); t.backgroundColor = color("#14284a", 0.92)
        t.cornerRadius = 14; t.contentsScale = screen.backingScaleFactor
        let w: CGFloat = 340
        let h = ceil((text as NSString).boundingRect(with: CGSize(width: w - 32, height: 400), options: .usesLineFragmentOrigin,
                                                   attributes: [.font: NSFont.systemFont(ofSize: 15, weight: .medium)]).height) + 26
        t.frame = CGRect(x: min(max(10, p.x - w / 2), W - w - 10), y: max(topInset + 50, p.y - h - 40), width: w, height: h)
        // CATextLayer has no padding; inset with a container border instead.
        t.borderWidth = 13; t.borderColor = color("#14284a", 0.92)
        root.addSublayer(t)
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) {
            CATransaction.begin(); CATransaction.setCompletionBlock { t.removeFromSuperlayer() }; t.opacity = 0; CATransaction.commit()
        }
    }
}

// MARK: - App

final class App: NSObject, NSApplicationDelegate {
    static let shared = App()
    var overlays: [Overlay] = []
    var styleOverride: String?
    var overrideUntil = Date.distantPast
    var partyUntil = Date.distantPast
    var nextSanta = Date.distantFuture
    var started = Date()
    var nyFired = false

    var main: Overlay? { overlays.first { $0.isMain } }

    func applicationDidFinishLaunching(_ n: Notification) {
        loadSettings()
        rebuild()
        DistributedNotificationCenter.default().addObserver(self, selector: #selector(command(_:)), name: NOTE, object: nil, suspensionBehavior: .deliverImmediately)
        NotificationCenter.default.addObserver(self, selector: #selector(screensChanged), name: NSApplication.didChangeScreenParametersNotification, object: nil)
        scheduleSanta()
        // Lights, pile growth, Santa schedule and timed effects.
        Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in self?.tick() }
        // Mouse polling only matters while Santa or a gift is on screen.
        Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in self?.pollMouse() }
    }

    @objc func screensChanged() { rebuild() }
    func rebuild() {
        overlays.forEach { $0.close() }
        let screens = NSScreen.screens
        overlays = screens.enumerated().map { Overlay(screen: $1, isMain: $0 == 0) }
    }

    @objc func command(_ n: Notification) {
        guard let cmd = n.object as? String else { return }
        switch cmd {
        case "reload":
            loadSettings()
            if !B("enabled", true) { NSApp.terminate(nil); return } // switched off in settings
            overlays.forEach { $0.apply() }; scheduleSanta()
        case "santa": main?.flySanta()
        case "fireworks": overlays.forEach { $0.fireworks() }
        case "confetti": overlays.forEach { $0.confetti() }
        case "surprise": if let m = main { surprise(from: m, at: CGPoint(x: m.W / 2, y: m.H / 2)) }
        case "clear": overlays.forEach { $0.pileLevel = 0; $0.drawPile() }
        case "quit": NSApp.terminate(nil)
        default: break
        }
    }

    func scheduleSanta() {
        guard B("santa", true), !reduceMotion else { nextSanta = .distantFuture; return }
        let r: ClosedRange<Double> = ["rare": 600.0...1200.0, "often": 45.0...120.0][S("santaFreq", "normal")] ?? 180.0...420.0
        nextSanta = Date().addingTimeInterval(Double.random(in: r))
    }

    func surprise(from o: Overlay, at p: CGPoint) {
        o.burst(at: p, tint: color("#fff3b0"))
        switch Int.random(in: 0..<7) {
        case 0: overlays.forEach { $0.fireworks() }
        case 1: overlays.forEach { $0.confetti() }
        case 2: timedStyle("golden", 20); o.bubble("✨ 20 seconds of golden snow!", at: p)
        case 3: timedStyle("blizzard", 15); o.bubble("🌨️ Blizzard! Hold on to your hat.", at: p)
        case 4:
            var list = cfg["snowmen"] as? [[String: Any]] ?? []
            list.append(["x": Double(min(max(60, p.x), o.W - 60) / o.W), "v": Int.random(in: 0..<6)])
            saveSnowmen(list)
            main?.buildSnowmen()
            o.bubble("☃️ A snowman came to visit!", at: p)
        case 5: partyUntil = Date().addingTimeInterval(12); overlays.forEach { $0.buildLights() }; o.bubble("💡 Light party!", at: p)
        default: o.bubble("🎁 " + JOKES.randomElement()!, at: p)
        }
    }
    func timedStyle(_ s: String, _ secs: Double) {
        styleOverride = s; overrideUntil = Date().addingTimeInterval(secs)
        overlays.forEach { $0.buildSnow() }
    }

    func tick() {
        let now = Date(), t = now.timeIntervalSince(started)
        overlays.forEach { $0.tickLights(t) }
        if styleOverride != nil, now > overrideUntil { styleOverride = nil; overlays.forEach { $0.buildSnow() } }
        if partyUntil != .distantPast, now > partyUntil { partyUntil = .distantPast; overlays.forEach { $0.buildLights() } }
        if now > nextSanta { main?.flySanta(); scheduleSanta() }
        // Pile grows over ~4 minutes while it snows.
        if Int(t * 10) % 20 == 0, B("snow", true) {
            for o in overlays where o.pileLevel < 1 { o.pileLevel = min(1, o.pileLevel + 0.017); CATransaction.begin(); CATransaction.setDisableActions(true); o.drawPile(); CATransaction.commit() }
        }
        for o in overlays {
            for (i, g) in o.giftLayers.enumerated().reversed() where now.timeIntervalSince(g.born) > 120 { g.layer.removeFromSuperlayer(); o.giftLayers.remove(at: i) }
        }
        let c = Calendar.current.dateComponents([.month, .day, .hour, .minute], from: now)
        if B("newYear", true), c.month == 1, c.day == 1, c.hour == 0, (c.minute ?? 9) < 2, !nyFired {
            nyFired = true
            overlays.forEach { $0.fireworks(count: 40, over: 30) }
        }
    }

    func pollMouse() {
        let m = NSEvent.mouseLocation
        for o in overlays {
            let active = o.santa != nil || !o.giftLayers.isEmpty
            let hit = active && o.screen.frame.contains(m) && o.interactive(at: CGPoint(x: m.x - o.screen.frame.minX, y: o.screen.frame.maxY - m.y))
            if o.window.ignoresMouseEvents == hit { o.window.ignoresMouseEvents = !hit }
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory) // no Dock icon
app.delegate = App.shared
signal(SIGTERM) { _ in exit(0) }
app.run()
