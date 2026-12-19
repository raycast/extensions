// Wipedown engine: swallows keyboard and/or trackpad input so a Mac can be cleaned, and turns the
// clean into a small game: a live coverage map of every key you've wiped, combos, row clears,
// a full-sweep speedrun with a personal best, a grade and XP at the end.
//
// Themes change the wrapping only. The keyboard, the timer, the trackpad grid and the unlock hint
// are identical in every theme; the scene around them, the words, the sounds and one signature
// per-key effect are the theme's.
//
// Built by `ray build` through extensions-swift-tools. API.swift exposes it to TypeScript;
// `runEngine` hands the arguments below to `engineMain`.
//
// Arguments:
//   wipedown --check                         exit 0 if the launching app has Accessibility access
//   wipedown [--seconds 120] [--hold 2] [--lock all|keyboard|trackpad] [--overlay map|black|white]
//            [--theme ID|surprise] [--pb SECONDS] [--sound] [--log FILE] [--pidfile FILE]
//   wipedown --preview FILE.png [--theme ID] [--card]      render a sample frame, lock nothing
//
// Unlock: hold LEFT ⌘ + RIGHT ⌘ (and nothing else) for --hold seconds.
//         keyboard-only mode: also a Done button (the trackpad still works).
//         trackpad-only mode: also Esc (the keyboard still works).
// Safety: auto-unlock after --seconds; a watchdog thread hard-exits 5 s later no matter what;
//         SIGTERM / SIGINT unlock cleanly.
// Cannot block: the power / Touch ID button and the lid (hardware).

import Cocoa
import ApplicationServices
import IOKit.pwr_mgt

// Globals initialise lazily, on first use. engineMain parses the arguments and builds the keyboard
// before anything reads the globals that depend on them.

// MARK: - options

enum LockMode: String { case all, keyboard, trackpad }
enum OverlayMode: String { case map, black, white }

var seconds: Double = 120
var holdSeconds: Double = 2
var lockMode = LockMode.all
var overlayMode = OverlayMode.map
var themeID = "surprise"
var personalBest: Double?
var playSound = false
var logPath: String?
var pidPath: String?
var previewPath: String?
var previewCard = false
var browseMode = false     // live theme browser: nothing is locked, no Accessibility needed
var introSeconds: Double = 5   // the how-to card in the middle; 0 = off
let debugEvents = ProcessInfo.processInfo.environment["WIPEDOWN_DEBUG"] != nil

func die(_ msg: String, _ code: Int32 = 2) -> Never {
    FileHandle.standardError.write(("wipedown: " + msg + "\n").data(using: .utf8)!)
    exit(code)
}

func parseArgs(_ args: [String]) {
var argv = args.makeIterator()
while let a = argv.next() {
    func value() -> String { guard let v = argv.next() else { die("\(a) needs a value") }; return v }
    switch a {
    case "--check": exit(AXIsProcessTrusted() ? 0 : 1)
    case "--seconds", "--timeout":
        guard let n = Double(value()), n >= 3, n <= 1800 else { die("--seconds takes 3…1800") }
        seconds = n
    case "--hold":
        guard let n = Double(value()), n >= 0.5, n <= 10 else { die("--hold takes 0.5…10") }
        holdSeconds = n
    case "--lock":
        guard let m = LockMode(rawValue: value()) else { die("--lock takes all|keyboard|trackpad") }
        lockMode = m
    case "--overlay":
        guard let m = OverlayMode(rawValue: value()) else { die("--overlay takes map|black|white") }
        overlayMode = m
    case "--theme": themeID = value()
    case "--pb":
        guard let n = Double(value()), n > 0 else { die("--pb takes seconds") }
        personalBest = n
    case "--sound": playSound = true
    case "--log": logPath = value()
    case "--pidfile": pidPath = value()
    case "--preview": previewPath = value()
    case "--card": previewCard = true
    case "--browse": browseMode = true
    case "--intro":
        guard let n = Double(value()), n >= 0, n <= 30 else { die("--intro takes 0…30") }
        introSeconds = n
    case "-h", "--help":
        print("wipedown [--seconds N] [--hold N] [--lock all|keyboard|trackpad] [--overlay map|black|white] [--theme ID|surprise] [--pb N] [--sound] [--log FILE] [--pidfile FILE] | --check | --preview FILE [--theme ID] [--card]")
        exit(0)
    default: die("unknown option \(a)")
    }
}
}

let lockKeyboard = lockMode != .trackpad
let lockTrackpad = lockMode != .keyboard

// MARK: - small helpers

func hex(_ h: UInt32, _ a: CGFloat = 1) -> NSColor {
    NSColor(srgbRed: CGFloat((h >> 16) & 0xFF) / 255, green: CGFloat((h >> 8) & 0xFF) / 255,
            blue: CGFloat(h & 0xFF) / 255, alpha: a)
}

struct Seeded {                                   // deterministic scenery: no jitter between frames
    var s: UInt64
    init(_ seed: UInt64) { s = seed &* 6364136223846793005 &+ 1442695040888963407 }
    mutating func d() -> Double { s = s &* 6364136223846793005 &+ 1442695040888963407; return Double(s >> 11) / Double(UInt64(1) << 53) }
    mutating func r(_ lo: Double, _ hi: Double) -> CGFloat { CGFloat(lo + (hi - lo) * d()) }
}

func easeOut(_ x: Double) -> Double { let c = min(1, max(0, x)); return 1 - pow(1 - c, 3) }

func text(_ s: String, center p: CGPoint, size: CGFloat, color: NSColor, weight: NSFont.Weight = .regular,
          mono: Bool = false, serif: Bool = false) {
    var font = mono ? NSFont.monospacedSystemFont(ofSize: size, weight: weight) : NSFont.systemFont(ofSize: size, weight: weight)
    if serif, let d = font.fontDescriptor.withDesign(.serif), let f = NSFont(descriptor: d, size: size) { font = f }
    let attr = NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: color])
    let sz = attr.size()
    attr.draw(at: CGPoint(x: p.x - sz.width / 2, y: p.y - sz.height / 2))
}

func rotated(at p: CGPoint, degrees: CGFloat, _ body: () -> Void) {
    NSGraphicsContext.saveGraphicsState()
    let t = NSAffineTransform(); t.translateX(by: p.x, yBy: p.y); t.rotate(byDegrees: degrees); t.concat()
    body()
    NSGraphicsContext.restoreGraphicsState()
}

func leaf(at p: CGPoint, length: CGFloat, degrees: CGFloat, color: NSColor) {
    rotated(at: p, degrees: degrees) {
        color.setFill()
        NSBezierPath(ovalIn: CGRect(x: 0, y: -length * 0.22, width: length, height: length * 0.44)).fill()
    }
}

// MARK: - keyboard model (MacBook ANSI layout, in key units)

struct Key {
    let name: String
    let codes: Set<Int64>      // virtual keycodes (keyDown / flagsChanged)
    let media: Set<Int>        // NX_KEYTYPE_* for media keys (system-defined events)
    let rect: CGRect           // in key units, origin top-left
    let row: Int
    let trackable: Bool
}

var keys: [Key] = []
let fRowHeight: CGFloat = 0.62
let gap: CGFloat = 0.12
let rowNames = ["function row", "number row", "top row", "home row", "bottom row", "space row"]

func row(_ index: Int, _ y: CGFloat, _ h: CGFloat, _ items: [(String, [Int64], [Int], CGFloat)]) {
    var x: CGFloat = 0
    for (name, codes, media, w) in items {
        keys.append(Key(name: name, codes: Set(codes), media: Set(media),
                        rect: CGRect(x: x, y: y, width: w - gap, height: h - gap), row: index,
                        trackable: !(codes.isEmpty && media.isEmpty)))
        x += w
    }
}

func buildKeyboard() {
    var y: CGFloat = 0
    // function row: regular F-key codes + the special codes / media types Apple keyboards send
    row(0, y, fRowHeight, [
        ("esc", [53], [], 1.5),
        ("F1", [122, 145], [3], 1), ("F2", [120, 144], [2], 1), ("F3", [99, 160], [], 1),
        ("F4", [118, 131, 177], [], 1), ("F5", [96, 176], [22], 1), ("F6", [97, 178], [21], 1),
        ("F7", [98], [18, 20], 1), ("F8", [100], [16], 1), ("F9", [101], [17, 19], 1),
        ("F10", [109], [7], 1), ("F11", [103], [1], 1), ("F12", [111], [0], 1),
        ("⏻", [], [], 1.5),   // Touch ID: hardware, never reaches software
    ])
    y += fRowHeight
    row(1, y, 1, [("`", [50], [], 1), ("1", [18], [], 1), ("2", [19], [], 1), ("3", [20], [], 1),
                  ("4", [21], [], 1), ("5", [23], [], 1), ("6", [22], [], 1), ("7", [26], [], 1),
                  ("8", [28], [], 1), ("9", [25], [], 1), ("0", [29], [], 1), ("-", [27], [], 1),
                  ("=", [24], [], 1), ("delete", [51], [], 2)])
    y += 1
    row(2, y, 1, [("tab", [48], [], 1.5), ("Q", [12], [], 1), ("W", [13], [], 1), ("E", [14], [], 1),
                  ("R", [15], [], 1), ("T", [17], [], 1), ("Y", [16], [], 1), ("U", [32], [], 1),
                  ("I", [34], [], 1), ("O", [31], [], 1), ("P", [35], [], 1), ("[", [33], [], 1),
                  ("]", [30], [], 1), ("\\", [42], [], 1.5)])
    y += 1
    row(3, y, 1, [("caps", [57], [], 1.75), ("A", [0], [], 1), ("S", [1], [], 1), ("D", [2], [], 1),
                  ("F", [3], [], 1), ("G", [5], [], 1), ("H", [4], [], 1), ("J", [38], [], 1),
                  ("K", [40], [], 1), ("L", [37], [], 1), (";", [41], [], 1), ("'", [39], [], 1),
                  ("return", [36], [], 2.25)])
    y += 1
    row(4, y, 1, [("shift", [56], [], 2.25), ("Z", [6], [], 1), ("X", [7], [], 1), ("C", [8], [], 1),
                  ("V", [9], [], 1), ("B", [11], [], 1), ("N", [45], [], 1), ("M", [46], [], 1),
                  (",", [43], [], 1), (".", [47], [], 1), ("/", [44], [], 1), ("shift ", [60], [], 2.75)])
    y += 1
    row(5, y, 1, [("fn", [63, 179], [], 1), ("control", [59], [], 1), ("option", [58], [], 1),
                  ("⌘", [55], [], 1.25), ("space", [49], [], 5.5), ("⌘ ", [54], [], 1.25),
                  ("option ", [61], [], 1)])
    // arrow cluster: ← and → half height at the bottom, ↑ / ↓ stacked in the middle
    let ax: CGFloat = 12, half = (1 - gap) / 2
    for (n, c, dx, dy) in [("←", Int64(123), CGFloat(0), CGFloat(0.5)), ("↑", 126, 1, 0), ("↓", 125, 1, 0.5), ("→", 124, 2, 0.5)] {
        keys.append(Key(name: n, codes: [c], media: [], rect: CGRect(x: ax + dx, y: y + dy, width: 1 - gap, height: half), row: 5, trackable: true))
    }
    for (i, k) in keys.enumerated() {
        for c in k.codes { codeToKey[c] = i }
        for m in k.media { mediaToKey[m] = i }
    }
}
let keyboardUnits = CGSize(width: 15, height: fRowHeight + 5)
let trackableKeys = keys.indices.filter { keys[$0].trackable }

var codeToKey: [Int64: Int] = [:]
var mediaToKey: [Int: Int] = [:]

// MARK: - session state (main thread only)

var started = Date()
var hit = Set<Int>()
var hitOrder: [Int] = []
var firstHit: [Int: Date] = [:]
var otherKeyPresses = 0
var combo = 0, maxCombo = 0
var lastNewKeyAt = Date.distantPast
var rowsCleared = Set<Int>()
var fullSweepAt: Double?
var newPB = false
var banner: (text: String, at: Date)?

let gridW = 24, gridH = 14
var padCells = Set<Int>()
var padPos = CGPoint(x: 0.5, y: 0.5)
var padEvents = 0
var totalEvents = 0

var keysDown = Set<Int64>()
var flags = CGEventFlags()
var chordSince: Date?
var tap: CFMachPort?
var finished = false
var showingResults: Date?
var introAt: Date?

struct Particle { var p: CGPoint; var v: CGVector; var life: Double; let maxLife: Double; let color: NSColor; let size: CGFloat; let spin: CGFloat }
var particles: [Particle] = []

struct Layout { var u: CGFloat = 40; var kb = CGRect.zero; var pad = CGRect.zero; var top: CGFloat = 0; var bottom: CGFloat = 0; var bounds = CGRect.zero }
var liveLayout = Layout()

func keyRect(_ i: Int, _ L: Layout) -> CGRect {
    let r = keys[i].rect
    return CGRect(x: L.kb.minX + r.minX * L.u, y: L.kb.minY + r.minY * L.u, width: r.width * L.u, height: r.height * L.u)
}

func keyCoverage() -> Double { Double(hit.intersection(trackableKeys).count) / Double(trackableKeys.count) }
func padCoverage() -> Double { Double(padCells.count) / Double(gridW * gridH) }
func elapsed() -> Double { Date().timeIntervalSince(started) }

// MARK: - themes: the wrapping

struct Theme {
    let id: String
    let name: String
    let headline: String                 // the joke on the door
    let hitWord: String                  // "59/77 keys <watered>"
    let sweep: String                    // full-sweep banner
    let quips: [String]
    let top: NSColor, bottom: NSColor    // background gradient
    let fg: NSColor
    let accent: NSColor
    let confetti: [NSColor]
    let sounds: (start: String, hit: String, sweep: String)
    let serif: Bool
    let scene: (Layout, Double) -> Void                  // behind everything (layout, time)
    let mark: (CGRect, Int, Double) -> Void              // per wiped key (rect, key index, seconds since wiped)
    let over: (Layout, Double) -> Void                   // after the keyboard
}

let noDraw: (Layout, Double) -> Void = { _, _ in }

// greenhouse: wiped keys sprout; the vines climb as coverage grows
let greenhouse = Theme(
    id: "greenhouse", name: "Greenhouse", headline: "the greenhouse is closed for watering",
    hitWord: "watered", sweep: "full bloom",
    quips: ["keys need water too", "photosynthesis in progress", "no, the cat can't type right now either",
            "talk to your keyboard. it helps", "organic, free-range crumbs only"],
    top: hex(0x12301c), bottom: hex(0x06120a), fg: hex(0xe9f5e1), accent: hex(0x86e07d),
    confetti: [hex(0xff9ec7), hex(0xffe27a), hex(0x86e07d), hex(0xffffff)],
    sounds: ("Purr", "Pop", "Glass"), serif: true,
    scene: { L, t in
        let b = L.bounds
        hex(0x1c140c).setFill(); CGRect(x: 0, y: b.maxY - 46, width: b.width, height: 46).fill()
        let growth = CGFloat(0.25 + 0.7 * keyCoverage())
        for (side, x0) in [(0, b.minX + 70), (1, b.maxX - 70)] {
            // pot
            let pot = NSBezierPath()
            pot.move(to: CGPoint(x: x0 - 38, y: b.maxY - 110)); pot.line(to: CGPoint(x: x0 + 38, y: b.maxY - 110))
            pot.line(to: CGPoint(x: x0 + 28, y: b.maxY - 46)); pot.line(to: CGPoint(x: x0 - 28, y: b.maxY - 46)); pot.close()
            hex(0xb5623c).setFill(); pot.fill()
            hex(0x9a5032).setFill(); CGRect(x: x0 - 42, y: b.maxY - 118, width: 84, height: 12).fill()
            // vine
            let topY = b.maxY - 112 - (b.height - 160) * growth
            let vine = NSBezierPath(); vine.lineWidth = 4; vine.lineCapStyle = .round
            var y = b.maxY - 112, n = 0
            vine.move(to: CGPoint(x: x0, y: y))
            while y > topY {
                y -= 8
                let x = x0 + sin(Double(y) / 38 + Double(side) * 2 + t * 0.6) * 14
                vine.line(to: CGPoint(x: x, y: y))
                if n % 8 == 0 {
                    leaf(at: CGPoint(x: x, y: y), length: 26, degrees: (n / 8) % 2 == 0 ? -150 : -30, color: hex(0x4f9d52))
                }
                n += 1
            }
            hex(0x2f6b3a).setStroke(); vine.stroke()
            if keyCoverage() > 0.95 {                          // full bloom: flowers on top
                for k in 0..<5 {
                    let a = Double(k) / 5 * 2 * .pi + t
                    hex(0xff9ec7).setFill()
                    NSBezierPath(ovalIn: CGRect(x: x0 + cos(a) * 10 - 7, y: topY + sin(a) * 10 - 7, width: 14, height: 14)).fill()
                }
                hex(0xffe27a).setFill(); NSBezierPath(ovalIn: CGRect(x: x0 - 6, y: topY - 6, width: 12, height: 12)).fill()
            }
        }
    },
    mark: { r, i, age in
        let s = CGFloat(easeOut(age / 0.45))
        let base = CGPoint(x: r.maxX - r.width * 0.22, y: r.minY + r.height * 0.42)
        let stem = NSBezierPath(); stem.lineWidth = max(1.5, r.height * 0.05); stem.lineCapStyle = .round
        stem.move(to: base); stem.line(to: CGPoint(x: base.x, y: base.y - r.height * 0.26 * s))
        hex(0x2f8a3a).setStroke(); stem.stroke()
        let tip = CGPoint(x: base.x, y: base.y - r.height * 0.26 * s)
        leaf(at: tip, length: r.height * 0.2 * s, degrees: -160, color: hex(0x9be37f))
        leaf(at: tip, length: r.height * 0.2 * s, degrees: -20, color: hex(0x9be37f))
    },
    over: noDraw)

// neon night: every wiped key lights a window in the city; the billboard shows the score
let neon = Theme(
    id: "neon", name: "Neon Night", headline: "curfew: keyboard off the streets",
    hitWord: "lit", sweep: "the whole city is lit",
    quips: ["the trackpad is under curfew too", "rain on the glass, crumbs on the keys", "open 24/7. except this keyboard",
            "a taxi honks at the F-row", "somewhere, a synth plays one long note"],
    top: hex(0x07071a), bottom: hex(0x1d0b30), fg: hex(0xeae6ff), accent: hex(0x3ef0ff),
    confetti: [hex(0x3ef0ff), hex(0xff4fd8), hex(0xffcf6b)],
    sounds: ("Funk", "Tink", "Hero"), serif: false,
    scene: { L, t in
        let b = L.bounds
        var rng = Seeded(7)
        let lit = keyCoverage()
        var x = b.minX - 10
        var tallest = CGRect.zero
        while x < b.maxX {
            let w = rng.r(60, 130), h = min(rng.r(90, 300), max(60, b.maxY - L.bottom - 100))
            let r = CGRect(x: x, y: b.maxY - h, width: w, height: h)
            if h > tallest.height && x > b.width * 0.55 && x < b.width * 0.85 { tallest = r }
            hex(0x0c0c24).setFill(); r.fill()
            var wy = r.minY + 14
            while wy < r.maxY - 10 {
                var wx = r.minX + 10
                while wx < r.maxX - 12 {
                    let on = rng.d() < lit * 0.92 + 0.04
                    (on ? hex(0xffcf6b, 0.85) : hex(0x1b1b3c)).setFill()
                    CGRect(x: wx, y: wy, width: 7, height: 10).fill()
                    wx += 15
                }
                wy += 18
            }
            x += w + rng.r(2, 14)
        }
        // billboard on the tallest tower: the live score, in neon
        if tallest.width > 0 {
            let bb = CGRect(x: b.minX + 60, y: b.minY + 60, width: 150, height: 52)   // hung in the sky, clear of the HUD
            hex(0x120a22).setFill(); NSBezierPath(roundedRect: bb, xRadius: 6, yRadius: 6).fill()
            let flick = 0.75 + 0.25 * abs(sin(t * 9) * sin(t * 2.3))
            for (wdt, a) in [(10.0, 0.08), (5.0, 0.2), (1.5, 0.9)] {
                let p = NSBezierPath(roundedRect: bb, xRadius: 6, yRadius: 6); p.lineWidth = CGFloat(wdt)
                hex(0xff4fd8, CGFloat(a * flick)).setStroke(); p.stroke()
            }
            text("\(Int(lit * 100))% CLEAN", center: CGPoint(x: bb.midX, y: bb.midY), size: 18,
                 color: hex(0xff4fd8, CGFloat(flick)), weight: .bold, mono: true)
        }
    },
    mark: { r, i, age in
        let c = i % 2 == 0 ? hex(0x3ef0ff) : hex(0xff4fd8)
        let flick = age < 0.5 ? 0.4 + 0.6 * abs(sin(age * 40)) : 1
        for (wdt, a) in [(8.0, 0.1), (4.0, 0.25), (1.6, 0.95)] {
            let p = NSBezierPath(roundedRect: r, xRadius: r.height * 0.14, yRadius: r.height * 0.14); p.lineWidth = CGFloat(wdt)
            c.withAlphaComponent(CGFloat(a * flick)).setStroke(); p.stroke()
        }
    },
    over: noDraw)

// deep sea: rinsed keys send bubbles up; the seaweed sways
let deepSea = Theme(
    id: "deepsea", name: "Deep Sea", headline: "submerged · please don't tap the glass",
    hitWord: "rinsed", sweep: "the reef is spotless",
    quips: ["the trackpad is a protected reef", "a crab is judging your F-row", "glub",
            "pressure at this depth: ~0 keystrokes", "the fish have seen worse keyboards"],
    top: hex(0x05384a), bottom: hex(0x010a12), fg: hex(0xdff8ff), accent: hex(0x4fe3c1),
    confetti: [hex(0xbff6ff), hex(0x4fe3c1), hex(0xffffff)],
    sounds: ("Submarine", "Bottle", "Glass"), serif: false,
    scene: { L, t in
        let b = L.bounds
        for k in 0..<6 {                                       // light rays
            let x = b.width * (0.1 + 0.17 * CGFloat(k)) + CGFloat(sin(t * 0.4 + Double(k)) * 30)
            let p = NSBezierPath()
            p.move(to: CGPoint(x: x - 20, y: b.minY)); p.line(to: CGPoint(x: x + 20, y: b.minY))
            p.line(to: CGPoint(x: x + 140, y: b.maxY)); p.line(to: CGPoint(x: x - 60, y: b.maxY)); p.close()
            hex(0x9fe9ff, 0.035).setFill(); p.fill()
        }
        var rng = Seeded(11)
        for _ in 0..<40 {                                      // ambient bubbles
            let x = rng.r(0, Double(b.width)), sp = Double(rng.r(18, 50)), off = Double(rng.r(0, 2000)), s = rng.r(3, 9)
            let y = b.maxY - CGFloat((t * sp + off).truncatingRemainder(dividingBy: Double(b.height + 40)))
            let p = NSBezierPath(ovalIn: CGRect(x: x + CGFloat(sin(t + off) * 6), y: y, width: s, height: s)); p.lineWidth = 1
            hex(0xbff6ff, 0.25).setStroke(); p.stroke()
        }
        hex(0x0b2a2a).setFill()                                // sand + seaweed
        let sand = NSBezierPath(); sand.move(to: CGPoint(x: 0, y: b.maxY))
        for x in stride(from: 0.0, through: Double(b.width), by: 20) { sand.line(to: CGPoint(x: x, y: Double(b.maxY) - 40 - sin(x / 140) * 14)) }
        sand.line(to: CGPoint(x: b.maxX, y: b.maxY)); sand.close(); sand.fill()
        for k in 0..<14 {
            let x0 = Double(rng.r(0, Double(b.width))), h = Double(rng.r(80, 220))
            let p = NSBezierPath(); p.lineWidth = 6; p.lineCapStyle = .round
            p.move(to: CGPoint(x: x0, y: Double(b.maxY) - 36))
            for s in stride(from: 0.0, through: h, by: 10) {
                p.line(to: CGPoint(x: x0 + sin(s / 30 + t * 1.2 + Double(k)) * s / 10, y: Double(b.maxY) - 36 - s))
            }
            hex(0x1f7a5a, 0.8).setStroke(); p.stroke()
        }
    },
    mark: { r, i, age in
        hex(0xffffff, 0.22).setFill()                          // the rinsed sheen
        NSBezierPath(ovalIn: CGRect(x: r.minX + r.width * 0.12, y: r.minY + r.height * 0.12, width: r.width * 0.3, height: r.height * 0.16)).fill()
        if age < 2.4 {
            for k in 0..<3 {
                let a = age - Double(k) * 0.25
                if a <= 0 { continue }
                let y = r.minY - CGFloat(a * 46), s = CGFloat(4 + k * 2)
                let x = r.midX + CGFloat(sin(a * 6 + Double(k * 2)) * 6)
                let p = NSBezierPath(ovalIn: CGRect(x: x - s / 2, y: y, width: s, height: s)); p.lineWidth = 1.2
                hex(0xbff6ff, CGFloat(max(0, 1 - a / 2.4))).setStroke(); p.stroke()
            }
        }
    },
    over: noDraw)

// cosmos: every wiped key becomes a star; the constellation follows the order you wiped them
let cosmos = Theme(
    id: "cosmos", name: "Cosmos", headline: "houston, the keyboard is in orbit",
    hitWord: "charted", sweep: "constellation complete",
    quips: ["in space no one can hear you press ⌘Q", "the trackpad is a dark side", "one small wipe for a key",
            "the crumbs are in low orbit", "naming this one 'the great keyboard'"],
    top: hex(0x02030a), bottom: hex(0x0b0f26), fg: hex(0xeef0ff), accent: hex(0xb9a6ff),
    confetti: [hex(0xffffff), hex(0xb9a6ff), hex(0xffe9a8)],
    sounds: ("Morse", "Tink", "Hero"), serif: false,
    scene: { L, t in
        let b = L.bounds
        var rng = Seeded(3)
        for _ in 0..<260 {
            let x = rng.r(0, Double(b.width)), y = rng.r(0, Double(b.height)), s = rng.r(0.6, 2.4)
            let ph = Double(rng.r(0, 6.28)), rate = Double(rng.r(0.5, 2.2))
            hex(0xffffff, CGFloat(0.25 + 0.6 * abs(sin(t * rate + ph)))).setFill()
            NSBezierPath(ovalIn: CGRect(x: x, y: y, width: s, height: s)).fill()
        }
        let pc = CGPoint(x: b.maxX - 190, y: b.minY + 170)    // planet with a ring
        hex(0x3b2f6b).setFill(); NSBezierPath(ovalIn: CGRect(x: pc.x - 60, y: pc.y - 60, width: 120, height: 120)).fill()
        hex(0x5a4aa0, 0.5).setFill(); NSBezierPath(ovalIn: CGRect(x: pc.x - 52, y: pc.y - 58, width: 70, height: 70)).fill()
        rotated(at: pc, degrees: -18) {
            let ring = NSBezierPath(ovalIn: CGRect(x: -105, y: -18, width: 210, height: 36)); ring.lineWidth = 4
            hex(0xb9a6ff, 0.55).setStroke(); ring.stroke()
        }
        let cycle = t.truncatingRemainder(dividingBy: 7)       // a shooting star every 7 s
        if cycle < 0.9 {
            let p0 = CGPoint(x: b.width * 0.15 + CGFloat(cycle) * 600, y: b.height * 0.12 + CGFloat(cycle) * 180)
            let s = NSBezierPath(); s.lineWidth = 2; s.move(to: p0); s.line(to: CGPoint(x: p0.x - 90, y: p0.y - 27))
            hex(0xffffff, CGFloat(1 - cycle / 0.9)).setStroke(); s.stroke()
        }
    },
    mark: { r, i, age in
        let c = CGPoint(x: r.minX + min(r.width, r.height) * 0.2, y: r.minY + r.height * 0.22)
        let s = r.height * 0.13 * CGFloat(easeOut(age / 0.3))
        let star = NSBezierPath()
        for k in 0..<8 {
            let a = Double(k) * .pi / 4, rr = k % 2 == 0 ? s : s * 0.35
            let p = CGPoint(x: c.x + CGFloat(cos(a)) * rr, y: c.y + CGFloat(sin(a)) * rr)
            k == 0 ? star.move(to: p) : star.line(to: p)
        }
        star.close(); hex(0xffffff, 0.95).setFill(); star.fill()
    },
    over: { L, t in
        guard hitOrder.count > 1 else { return }
        let p = NSBezierPath(); p.lineWidth = 1.2
        for (n, i) in hitOrder.enumerated() {
            let r = keyRect(i, L); let c = CGPoint(x: r.minX + min(r.width, r.height) * 0.2, y: r.minY + r.height * 0.22)
            n == 0 ? p.move(to: c) : p.line(to: c)
        }
        hex(0xb9a6ff, 0.45).setStroke(); p.stroke()
    })

// museum: wiped keys get a gold polish and a shine sweep; the keyboard is the exhibit
let museum = Theme(
    id: "museum", name: "Museum", headline: "please do not touch the exhibit",
    hitWord: "restored", sweep: "a masterpiece, restored",
    quips: ["flash photography is fine. touching is not", "the guard is watching the space bar",
            "on loan from your desk", "the gift shop sells this exact crumb", "audio guide: press nothing"],
    top: hex(0x2e0b14), bottom: hex(0x12040a), fg: hex(0xf6ecd9), accent: hex(0xe8c46a),
    confetti: [hex(0xe8c46a), hex(0xf6ecd9), hex(0xb0182f)],
    sounds: ("Ping", "Tink", "Glass"), serif: true,
    scene: { L, t in
        let b = L.bounds
        hex(0x000000, 0.25).setFill(); CGRect(x: 0, y: b.height * 0.78, width: b.width, height: b.height * 0.22).fill()
        hex(0xc9a24a, 0.35).setFill(); CGRect(x: 0, y: b.height * 0.78, width: b.width, height: 2).fill()
        let spot = NSGradient(starting: hex(0xfff2d0, 0.16), ending: hex(0xfff2d0, 0))!
        spot.draw(in: NSBezierPath(ovalIn: L.kb.insetBy(dx: -L.u * 3, dy: -L.u * 2.2)), relativeCenterPosition: .zero)
        let ropeY = b.maxY - 70                               // velvet ropes
        let posts = stride(from: 0.12, through: 0.88, by: 0.19).map { b.width * CGFloat($0) }
        for (n, x) in posts.enumerated() {
            if n > 0 {
                let r = NSBezierPath(); r.lineWidth = 7; r.lineCapStyle = .round
                r.move(to: CGPoint(x: posts[n - 1], y: ropeY))
                r.curve(to: CGPoint(x: x, y: ropeY), controlPoint1: CGPoint(x: posts[n - 1] + 40, y: ropeY + 38), controlPoint2: CGPoint(x: x - 40, y: ropeY + 38))
                hex(0x8e1027).setStroke(); r.stroke()
            }
            hex(0xc9a24a).setFill()
            CGRect(x: x - 4, y: ropeY, width: 8, height: 64).fill()
            NSBezierPath(ovalIn: CGRect(x: x - 9, y: ropeY - 12, width: 18, height: 18)).fill()
        }
    },
    mark: { r, i, age in
        hex(0xe8c46a, 0.22).setFill(); NSBezierPath(roundedRect: r, xRadius: r.height * 0.12, yRadius: r.height * 0.12).fill()
        if age < 0.8 {                                         // one shine sweep across the key
            NSGraphicsContext.saveGraphicsState()
            NSBezierPath(roundedRect: r, xRadius: r.height * 0.12, yRadius: r.height * 0.12).addClip()
            let x = r.minX - r.height + (r.width + r.height * 2) * CGFloat(age / 0.8)
            let band = NSBezierPath()
            band.move(to: CGPoint(x: x, y: r.maxY)); band.line(to: CGPoint(x: x + r.height * 0.35, y: r.maxY))
            band.line(to: CGPoint(x: x + r.height * 0.95, y: r.minY)); band.line(to: CGPoint(x: x + r.height * 0.6, y: r.minY)); band.close()
            hex(0xffffff, 0.55).setFill(); band.fill()
            NSGraphicsContext.restoreGraphicsState()
        }
    },
    over: { L, t in
        let f = L.kb.insetBy(dx: -L.u * 0.4, dy: -L.u * 0.3)
        let outer = NSBezierPath(rect: f); outer.lineWidth = L.u * 0.14
        hex(0xc9a24a).setStroke(); outer.stroke()
        let inner = NSBezierPath(rect: f.insetBy(dx: L.u * 0.14, dy: L.u * 0.14)); inner.lineWidth = 1.5
        hex(0x8a6a28).setStroke(); inner.stroke()
        // the wall label, gallery style
        let lx = f.maxX + L.u * 0.8
        if lx + 200 < L.bounds.maxX {
            let card = CGRect(x: lx, y: f.midY - 46, width: 200, height: 92)
            hex(0xf6ecd9, 0.92).setFill(); card.fill()
            text("Untitled (Keyboard)", center: CGPoint(x: card.midX, y: card.minY + 22), size: 14, color: hex(0x1c1410), weight: .semibold, serif: true)
            text("2026 · crumbs on aluminium", center: CGPoint(x: card.midX, y: card.minY + 46), size: 11, color: hex(0x4a3c30), serif: true)
            text("\(Int(keyCoverage() * 100))% restored", center: CGPoint(x: card.midX, y: card.minY + 68), size: 11, color: hex(0x8e1027), serif: true)
        }
    })

// crime scene: every key is dusted for prints; police tape on the corners
let crime = Theme(
    id: "crime", name: "Crime Scene", headline: "evidence is being dusted",
    hitWord: "dusted", sweep: "case closed",
    quips: ["the suspect was last seen near the F-row", "we found crumbs. many crumbs.", "nobody leaves until the space bar talks",
            "the trackpad has the right to remain silent", "it was the coffee. it's always the coffee"],
    top: hex(0x161616), bottom: hex(0x070707), fg: hex(0xf2f2f2), accent: hex(0xf5d90a),
    confetti: [hex(0xf5d90a), hex(0xffffff), hex(0x9a9a9a)],
    sounds: ("Sosumi", "Frog", "Hero"), serif: false,
    scene: { L, t in
        let b = L.bounds
        for (c, deg) in [(CGPoint(x: b.minX + 150, y: b.minY + 110), CGFloat(-28)), (CGPoint(x: b.maxX - 150, y: b.maxY - 110), CGFloat(-28))] {
            rotated(at: c, degrees: deg) {
                let tape = CGRect(x: -600, y: -22, width: 1200, height: 44)
                hex(0xf5d90a).setFill(); tape.fill()
                let attr = NSAttributedString(string: String(repeating: "DO NOT CROSS · WIPEDOWN IN PROGRESS · ", count: 5),
                                              attributes: [.font: NSFont.systemFont(ofSize: 18, weight: .black), .foregroundColor: NSColor.black])
                attr.draw(at: CGPoint(x: -600 + CGFloat((t * 30).truncatingRemainder(dividingBy: 200)) - 200, y: -12))
            }
        }
        // chalk outline of the victim: a crumb
        let cc = CGPoint(x: b.minX + 120, y: b.maxY - 170)
        let crumb = NSBezierPath(); crumb.lineWidth = 3
        var rng = Seeded(5)
        for k in 0...10 {
            let a = Double(k) / 10 * 2 * .pi, rr = Double(rng.r(34, 52))
            let p = CGPoint(x: Double(cc.x) + cos(a) * rr, y: Double(cc.y) + sin(a) * rr * 0.7)
            k == 0 ? crumb.move(to: p) : crumb.line(to: p)
        }
        crumb.close(); hex(0xffffff, 0.7).setStroke(); crumb.stroke()
        text("crumb #1", center: CGPoint(x: cc.x, y: cc.y + 62), size: 12, color: hex(0xffffff, 0.6), mono: true)
        // evidence markers: one per ten keys dusted
        for n in 0..<min(8, hit.count / 10) {
            let x = b.maxX - 120 - CGFloat(n) * 44, y = b.minY + 220
            let tent = NSBezierPath(); tent.move(to: CGPoint(x: x, y: y)); tent.line(to: CGPoint(x: x + 30, y: y))
            tent.line(to: CGPoint(x: x + 24, y: y - 30)); tent.line(to: CGPoint(x: x + 6, y: y - 30)); tent.close()
            hex(0xf5d90a).setFill(); tent.fill()
            text("\(n + 1)", center: CGPoint(x: x + 15, y: y - 14), size: 13, color: .black, weight: .bold, mono: true)
        }
    },
    mark: { r, i, age in
        let c = CGPoint(x: r.maxX - r.height * 0.26, y: r.maxY - r.height * 0.26)
        let s = r.height * 0.26
        let alpha = CGFloat(0.2 + 0.35 * easeOut(age / 0.6))
        for k in 0..<4 {
            let p = NSBezierPath(); p.lineWidth = 1
            let rr = s * (0.3 + 0.22 * CGFloat(k))
            p.appendArc(withCenter: c, radius: rr, startAngle: 200 + CGFloat(k * 12), endAngle: 520 - CGFloat(k * 20), clockwise: false)
            hex(0xf5d90a, alpha).setStroke(); p.stroke()
        }
    },
    over: noDraw)

// classic: just the map
let classic = Theme(
    id: "classic", name: "Classic", headline: "keyboard locked for cleaning",
    hitWord: "wiped", sweep: "full sweep",
    quips: [],
    top: hex(0x111111), bottom: hex(0x0a0a0a), fg: hex(0xffffff), accent: hex(0x59f2c7),
    confetti: [hex(0x59f2c7), hex(0xffffff)], sounds: ("Tink", "Pop", "Glass"), serif: false,
    scene: noDraw, mark: { _, _, _ in }, over: noDraw)

let themes = [greenhouse, neon, deepSea, cosmos, museum, crime, classic]

// what people can't see unless we tell them. shown in the quip line, alternating with the theme's jokes.
let tips = [
    "tip: double-tap both ⌥ to jump to another world",
    "tip: wipe every key for a full sweep. the clock is running",
    "tip: 16 achievements to find. open Wipedown in Raycast",
    "tip: the fn key counts. everyone forgets the fn key",
    "tip: Clean Screen turns every display black so smudges show",
    "tip: Lock Keyboard Only keeps the trackpad on",
]

var theme: Theme = {
    if themeID == "surprise" || themeID == "random" { return themes.filter { $0.id != "classic" }.randomElement()! }
    guard let t = themes.first(where: { $0.id == themeID }) else {
        die("unknown theme \(themeID). themes: surprise, " + themes.map(\.id).joined(separator: ", "))
    }
    return t
}()

// MARK: - sound

var lastHitSound = Date.distantPast
func sound(_ name: String, volume: Float = 0.6) {
    guard playSound, let s = NSSound(named: NSSound.Name(name))?.copy() as? NSSound else { return }
    s.volume = volume; s.play()
}

// MARK: - the game

func spawnConfetti() {
    let b = liveLayout.bounds
    for _ in 0..<180 {
        particles.append(Particle(p: CGPoint(x: CGFloat.random(in: b.minX...b.maxX), y: b.minY - 10),
                                  v: CGVector(dx: CGFloat.random(in: -80...80), dy: CGFloat.random(in: 120...420)),
                                  life: 0, maxLife: Double.random(in: 1.8...3.2), color: theme.confetti.randomElement()!,
                                  size: CGFloat.random(in: 5...10), spin: CGFloat.random(in: -400...400)))
    }
}

func markKey(_ i: Int) {
    guard keys[i].trackable, !hit.contains(i) else { return }
    let now = Date()
    hit.insert(i); hitOrder.append(i); firstHit[i] = now
    combo = now.timeIntervalSince(lastNewKeyAt) < 0.6 ? combo + 1 : 1
    maxCombo = max(maxCombo, combo)
    lastNewKeyAt = now
    if now.timeIntervalSince(lastHitSound) > 0.07 { sound(theme.sounds.hit, volume: 0.25); lastHitSound = now }

    let r = keys[i].row
    if !rowsCleared.contains(r), trackableKeys.filter({ keys[$0].row == r }).allSatisfy({ hit.contains($0) }) {
        rowsCleared.insert(r)
        banner = ("\(rowNames[r]) \(theme.hitWord)", now)
    }
    if fullSweepAt == nil, hit.count == trackableKeys.count {
        let s = elapsed()
        fullSweepAt = s
        newPB = personalBest.map { s < $0 } ?? true
        banner = ("\(theme.sweep) · \(String(format: "%.1f", s))s" + (newPB ? " · new best" : ""), now)
        sound(theme.sounds.sweep, volume: 0.8)
        spawnConfetti()
    }
}

func movePad(_ dx: Double, _ dy: Double) {
    // pointer deltas → rough finger travel across the pad (acceleration makes this approximate)
    padPos.x = min(1, max(0, padPos.x + dx / 900))
    padPos.y = min(1, max(0, padPos.y + dy / 600))
    let cx = min(gridW - 1, Int(padPos.x * Double(gridW)))
    let cy = min(gridH - 1, Int(padPos.y * Double(gridH)))
    padCells.insert(cy * gridW + cx)
}

struct Result {
    let score: Double, grade: String, verdict: String, xp: Int, keysHit: Int
}

func result() -> Result {
    if overlayMode != .map {                                  // screen cleans aren't graded on keys
        return Result(score: 1, grade: "screen", verdict: "screen cleaned", xp: min(30, Int(elapsed() / 4)), keysHit: hit.intersection(trackableKeys).count)
    }
    let kc = keyCoverage(), pc = min(1, padCoverage() / 0.6)
    let score: Double
    switch lockMode {
    case .all: score = 0.75 * kc + 0.25 * pc
    case .keyboard: score = kc
    case .trackpad: score = pc
    }
    let (g, v): (String, String) =
        score >= 0.99 ? ("S", "spotless") :
        score >= 0.9 ? ("A", "sparkling") :
        score >= 0.75 ? ("B", "pretty clean") :
        score >= 0.5 ? ("C", "dusted-ish") : ("D", "you mostly moved the crumbs around")
    let keysHit = hit.intersection(trackableKeys).count
    var xp = (lockKeyboard ? keysHit : 0) + (lockTrackpad ? Int(padCoverage() * 40) : 0) + min(maxCombo, 30)
    if fullSweepAt != nil { xp += 50 }
    if newPB { xp += 25 }
    return Result(score: score, grade: g, verdict: v, xp: xp, keysHit: keysHit)
}

// device-dependent modifier bits (IOKit NX_DEVICELCMDKEYMASK / NX_DEVICERCMDKEYMASK)
let leftCmdBit: UInt64 = 0x08, rightCmdBit: UInt64 = 0x10
let otherMods: CGEventFlags = [.maskShift, .maskControl, .maskAlternate, .maskSecondaryFn]

let leftAltBit: UInt64 = 0x20, rightAltBit: UInt64 = 0x40
let notAlt: CGEventFlags = [.maskShift, .maskControl, .maskCommand, .maskSecondaryFn]
var themesSeen: [String] = []

/// the theme's own symbols for progress: (filled, empty)
func pips() -> (String, String) {
    switch theme.id {
    case "greenhouse": return ("❀", "·")
    case "neon": return ("▮", "▯")
    case "deepsea": return ("◉", "○")
    case "cosmos": return ("✦", "·")
    case "museum": return ("◆", "◇")
    case "crime": return ("■", "□")
    default: return ("●", "○")
    }
}
func pipBar(_ p: Double, _ n: Int = 16) -> String {
    let (on, off) = pips(); let k = Int(min(1, max(0, p)) * Double(n))
    return String(repeating: on + " ", count: k) + String(repeating: off + " ", count: n - k)
}

// change world = DOUBLE-TAP both ⌥: both down together (nothing else), up within 0.6 s, twice within 1 s.
// any other key, media key or modifier in between cancels it, so a cloth on the bottom row can't trigger it.
var altDownAt: Date?
var altDirty = false
var altTaps: [Date] = []

func cancelAltTaps() {
    if altDownAt != nil { altDirty = true }
    altTaps.removeAll()
}

func trackAltTaps(_ type: CGEventType) {
    let now = Date()
    if type == .keyDown { cancelAltTaps(); return }
    guard type == .flagsChanged else { return }
    let raw = flags.rawValue
    let l = raw & leftAltBit != 0, r = raw & rightAltBit != 0
    let clean = flags.intersection(notAlt).isEmpty && keysDown.isEmpty
    if debugEvents { FileHandle.standardError.write("alt l=\(l) r=\(r) clean=\(clean) keysDown=\(keysDown) down=\(altDownAt != nil) dirty=\(altDirty) taps=\(altTaps.count)\n".data(using: .utf8)!) }
    if l && r && clean {
        if altDownAt == nil { altDownAt = now; altDirty = false }
    } else if !l && !r {
        if let down = altDownAt {
            altDownAt = nil
            if !altDirty && now.timeIntervalSince(down) < 0.6 {
                altTaps = altTaps.filter { now.timeIntervalSince($0) < 1.0 } + [now]
                if altTaps.count >= 2 {
                    altTaps.removeAll()
                    if overlayMode == .map && !browseMode { nextTheme() }
                }
            } else {
                altTaps.removeAll()
            }
        }
    } else if !clean {
        if altDownAt != nil { altDirty = true }
        altTaps.removeAll()
    }
}

var transitionAt: Date?

func nextTheme() {
    transitionAt = Date()
    let pool = themes.filter { $0.id != theme.id && $0.id != "classic" }
    let unseen = pool.filter { !themesSeen.contains($0.id) }
    theme = (unseen.isEmpty ? pool : unseen).randomElement()!
    themesSeen.append(theme.id)
    banner = ("→ " + theme.name.lowercased(), Date())
    sound(theme.sounds.start, volume: 0.6)
}

func chordHeld() -> Bool {
    let raw = flags.rawValue
    return raw & leftCmdBit != 0 && raw & rightCmdBit != 0
        && flags.intersection(otherMods).isEmpty && keysDown.isEmpty
}

let keyboardTypes: Set<UInt32> = [CGEventType.keyDown.rawValue, CGEventType.keyUp.rawValue,
                                  CGEventType.flagsChanged.rawValue, 14 /* NSEventTypeSystemDefined */]

// MARK: - overlay view

final class FirstClickButton: NSButton {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

final class MapView: NSView {
    var statusText = ""
    var primary = false
    override var isFlipped: Bool { true }

    func computeLayout() -> Layout {
        var L = Layout(); L.bounds = bounds
        L.u = min(bounds.width * 0.6 / keyboardUnits.width, (bounds.height * 0.5) / keyboardUnits.height, 64)
        let kbW = keyboardUnits.width * L.u, kbH = keyboardUnits.height * L.u
        let padW = lockTrackpad ? min(kbW * 0.42, 11 * L.u) : 0, padH = padW * 0.62
        let total = (lockKeyboard ? kbH : 0) + (lockTrackpad ? padH + (lockKeyboard ? L.u * 0.7 : 0) : 0)
        var y = bounds.midY - total / 2 + 24
        L.top = y
        if lockKeyboard { L.kb = CGRect(x: bounds.midX - kbW / 2, y: y, width: kbW, height: kbH); y += kbH + L.u * 0.7 }
        if lockTrackpad { L.pad = CGRect(x: bounds.midX - padW / 2, y: y, width: padW, height: padH); y += padH }
        L.bottom = y
        return L
    }

    override func draw(_ dirty: NSRect) {
        if showingResults != nil { drawResults(); return }
        let t = elapsed()

        if overlayMode != .map {                                // screen-cleaning modes: a whisper of text only
            (overlayMode == .white ? NSColor.white : NSColor.black).setFill(); bounds.fill()
            let c = overlayMode == .white ? NSColor.black : NSColor.white
            text(statusText, center: CGPoint(x: bounds.midX, y: bounds.maxY - 40), size: 13, color: c.withAlphaComponent(0.28), mono: true)
            return
        }

        let L = computeLayout()
        if primary { liveLayout = L }
        NSGradient(starting: theme.top, ending: theme.bottom)!.draw(in: bounds, angle: 90)
        theme.scene(L, t)

        // the same elements in every theme
        let fg = theme.fg
        text(theme.headline, center: CGPoint(x: bounds.midX, y: L.top - 96), size: 30, color: fg.withAlphaComponent(0.85), weight: .semibold, serif: theme.serif)
        let lockLine: String
        switch lockMode {
        case .all: lockLine = browseMode ? "preview · nothing is locked" : "keyboard + trackpad locked"
        case .keyboard: lockLine = "keyboard locked"
        case .trackpad: lockLine = "trackpad locked"
        }
        var sub = [lockLine]
        if lockKeyboard { sub.append("\(hit.intersection(trackableKeys).count)/\(trackableKeys.count) keys \(theme.hitWord)") }
        if lockTrackpad { sub.append("trackpad ~\(Int(padCoverage() * 100))%") }
        if let pb = personalBest, fullSweepAt == nil, lockKeyboard { sub.append("best sweep \(String(format: "%.1f", pb))s") }
        text(sub.joined(separator: "   ·   "), center: CGPoint(x: bounds.midX, y: L.top - 56), size: 15, color: theme.accent, mono: true)

        if lockKeyboard {
            let now = Date()
            for (i, k) in keys.enumerated() {
                let r = keyRect(i, L)
                let path = NSBezierPath(roundedRect: r, xRadius: L.u * 0.12, yRadius: L.u * 0.12)
                if !k.trackable {
                    fg.withAlphaComponent(0.05).setFill(); path.fill()
                } else if hit.contains(i) {
                    theme.accent.withAlphaComponent(0.28).setFill(); path.fill()
                } else {
                    hex(0x000000, 0.25).setFill(); path.fill()
                    fg.withAlphaComponent(0.3).setStroke(); path.lineWidth = 1.2; path.stroke()
                }
                if hit.contains(i) {
                    let age = now.timeIntervalSince(firstHit[i] ?? .distantPast)
                    theme.mark(r, i, age)
                    if age < 0.5 {                              // fresh wipe: flash + ring
                        theme.accent.withAlphaComponent(CGFloat(0.6 * (1 - age / 0.5))).setFill(); path.fill()
                        let g = CGFloat(easeOut(age / 0.5)) * L.u * 0.35
                        let ring = NSBezierPath(roundedRect: r.insetBy(dx: -g, dy: -g), xRadius: L.u * 0.2, yRadius: L.u * 0.2)
                        ring.lineWidth = 2; theme.accent.withAlphaComponent(CGFloat(1 - age / 0.5)).setStroke(); ring.stroke()
                    }
                }
                let labelColor = hit.contains(i) ? fg.withAlphaComponent(0.92) : fg.withAlphaComponent(k.trackable ? 0.55 : 0.2)
                text(k.name.trimmingCharacters(in: .whitespaces), center: CGPoint(x: r.midX, y: r.midY + (k.row == 0 ? 0 : r.height * 0.12)),
                     size: max(9, L.u * (k.name.count > 2 ? 0.2 : 0.28)), color: labelColor)
            }
        }
        theme.over(L, t)

        if lockTrackpad {
            let pr = L.pad
            let outline = NSBezierPath(roundedRect: pr, xRadius: L.u * 0.25, yRadius: L.u * 0.25)
            hex(0x000000, 0.3).setFill(); outline.fill()
            NSGraphicsContext.saveGraphicsState(); outline.addClip()
            let cw = pr.width / CGFloat(gridW), ch = pr.height / CGFloat(gridH)
            theme.accent.withAlphaComponent(0.45).setFill()
            for c in padCells {
                CGRect(x: pr.minX + CGFloat(c % gridW) * cw, y: pr.minY + CGFloat(c / gridW) * ch, width: cw + 0.5, height: ch + 0.5).fill()
            }
            NSGraphicsContext.restoreGraphicsState()
            fg.withAlphaComponent(0.3).setStroke(); outline.lineWidth = 1.2; outline.stroke()
            let dot = CGRect(x: pr.minX + padPos.x * pr.width - 4, y: pr.minY + padPos.y * pr.height - 4, width: 8, height: 8)
            theme.accent.setFill(); NSBezierPath(ovalIn: dot).fill()
        }

        drawIntro(L)
        drawCharge(L)

        // game HUD: combo, banners
        let sinceNew = Date().timeIntervalSince(lastNewKeyAt)
        if combo >= 4 && sinceNew < 1.2 {
            let a = CGFloat(1 - max(0, sinceNew - 0.6) / 0.6)
            // beside the keyboard when there is room, above its right edge otherwise
            let side = L.kb.maxX + L.u * 1.9 + 90 < bounds.maxX
            let p = side ? CGPoint(x: L.kb.maxX + L.u * 1.9, y: L.kb.minY + L.u * 1.2) : CGPoint(x: L.kb.maxX - 60, y: L.top - 128)
            text("×\(combo)", center: p, size: 26 + CGFloat(min(combo, 20)), color: theme.accent.withAlphaComponent(a), weight: .heavy, mono: true)
            text("combo", center: CGPoint(x: p.x, y: p.y + 26 + CGFloat(min(combo, 20)) * 0.5), size: 12, color: theme.fg.withAlphaComponent(0.6 * a), mono: true)
        }
        if let bn = banner {
            let age = Date().timeIntervalSince(bn.at)
            if age < 2.6 {
                let a = CGFloat(age < 0.2 ? age / 0.2 : max(0, 1 - (age - 1.8) / 0.8))
                let pop = 1 + 0.15 * CGFloat(max(0, 1 - age / 0.25))
                // a pill over the middle of the keyboard: readable on any theme, never fighting key labels
                let font = NSFont.systemFont(ofSize: 30 * pop, weight: .heavy)
                let w = NSAttributedString(string: bn.text, attributes: [.font: font]).size().width + 56
                let c = CGPoint(x: bounds.midX, y: lockKeyboard ? L.kb.midY : L.pad.midY)
                let pill = NSBezierPath(roundedRect: CGRect(x: c.x - w / 2, y: c.y - 34 * pop, width: w, height: 68 * pop), xRadius: 34 * pop, yRadius: 34 * pop)
                theme.bottom.withAlphaComponent(0.92 * a).setFill(); pill.fill()
                theme.accent.withAlphaComponent(a).setStroke(); pill.lineWidth = 2; pill.stroke()
                text(bn.text, center: c, size: 30 * pop, color: theme.accent.withAlphaComponent(a), weight: .heavy, serif: theme.serif)
            }
        }

        text(statusText, center: CGPoint(x: bounds.midX, y: L.bottom + 44), size: 14, color: fg.withAlphaComponent(0.55), mono: true)
        let slot = Int(t / 6)
        let quip = theme.quips.isEmpty || slot % 2 == 0 ? tips[(slot / 2) % tips.count] : theme.quips[(slot / 2) % theme.quips.count]
        text(quip, center: CGPoint(x: bounds.midX, y: L.bottom + 74), size: 14, color: fg.withAlphaComponent(0.4), serif: theme.serif)

        drawTransition()

        if primary {
            for p in particles {
                let a = CGFloat(max(0, 1 - p.life / p.maxLife))
                rotated(at: p.p, degrees: p.spin * CGFloat(p.life)) {
                    p.color.withAlphaComponent(a).setFill()
                    CGRect(x: -p.size / 2, y: -p.size / 4, width: p.size, height: p.size / 2).fill()
                }
            }
        }
    }

    /// after the first ⌥ ⌥ tap: one of two pips lit, a bar draining over the 1 s window, in the theme's look
    func drawCharge(_ L: Layout) {
        guard let last = altTaps.last, overlayMode == .map, !browseMode else { return }
        let age = Date().timeIntervalSince(last)
        if age >= 1.0 { return }
        let (on, off) = pips()
        let c = CGPoint(x: bounds.midX, y: L.top - 18)
        let pill = CGRect(x: c.x - 150, y: c.y - 22, width: 300, height: 44)
        let pop = CGFloat(1 + 0.12 * max(0, 1 - age / 0.15))
        theme.bottom.withAlphaComponent(0.94).setFill()
        NSBezierPath(roundedRect: pill.insetBy(dx: -6 * (pop - 1) * 10, dy: 0), xRadius: 22, yRadius: 22).fill()
        theme.accent.setStroke()
        let edge = NSBezierPath(roundedRect: pill, xRadius: 22, yRadius: 22); edge.lineWidth = 1.5; edge.stroke()
        text("\(on)  \(off)", center: CGPoint(x: pill.minX + 46, y: c.y), size: 20 * pop, color: theme.accent, weight: .bold)
        text("tap both ⌥ again", center: CGPoint(x: pill.midX + 26, y: c.y - 3), size: 14, color: theme.fg.withAlphaComponent(0.9), weight: .semibold, serif: theme.serif)
        let track = CGRect(x: pill.minX + 92, y: c.y + 10, width: 180, height: 3)
        theme.fg.withAlphaComponent(0.15).setFill(); track.fill()
        theme.accent.setFill(); CGRect(x: track.minX, y: track.minY, width: track.width * CGFloat(1 - age), height: 3).fill()
    }

    /// the switch itself: a band sweeps across the screen dressed as the NEW world
    func drawTransition() {
        guard let at = transitionAt else { return }
        let age = Date().timeIntervalSince(at), dur = 0.85
        if age >= dur { return }
        let b = bounds, bw = b.width * 0.42
        let x = -bw + (b.width + bw * 2) * CGFloat(easeOut(age / dur))
        let band = CGRect(x: x - bw / 2, y: b.minY, width: bw, height: b.height)
        NSGraphicsContext.saveGraphicsState()
        NSBezierPath(rect: band).addClip()
        NSGradient(starting: theme.top.withAlphaComponent(0.92), ending: theme.bottom.withAlphaComponent(0.92))!.draw(in: band, angle: 90)
        var rng = Seeded(UInt64(abs(theme.id.hashValue % 9973)) + 1)
        let t = age
        switch theme.id {
        case "greenhouse":
            for _ in 0..<60 {
                let p = CGPoint(x: band.minX + rng.r(0, Double(bw)), y: rng.r(0, Double(b.height)) + CGFloat(sin(t * 8 + Double(rng.r(0, 6))) * 20))
                leaf(at: p, length: rng.r(22, 46), degrees: rng.r(0, 360) + CGFloat(t * 300), color: [hex(0x86e07d), hex(0x4f9d52), hex(0xff9ec7)][Int(rng.d() * 3)])
            }
        case "neon":
            for k in stride(from: 0.0, to: Double(b.height), by: 14) {
                (Int(k / 14) % 2 == 0 ? hex(0x3ef0ff, 0.5) : hex(0xff4fd8, 0.4)).setFill()
                CGRect(x: band.minX, y: CGFloat(k), width: bw, height: 2).fill()
            }
            hex(0xffffff, 0.9).setFill(); CGRect(x: band.maxX - 4, y: b.minY, width: 4, height: b.height).fill()
        case "deepsea":
            for _ in 0..<90 {
                let s = rng.r(6, 26)
                let p = CGPoint(x: band.minX + rng.r(0, Double(bw)), y: rng.r(0, Double(b.height)) - CGFloat(t * 400).truncatingRemainder(dividingBy: b.height))
                let o = NSBezierPath(ovalIn: CGRect(x: p.x, y: p.y < 0 ? p.y + b.height : p.y, width: s, height: s)); o.lineWidth = 2
                hex(0xbff6ff, 0.75).setStroke(); o.stroke()
            }
        case "cosmos":
            for _ in 0..<120 {
                let y = rng.r(0, Double(b.height)), len = rng.r(30, 160)
                let x0 = band.minX + rng.r(0, Double(bw))
                let l = NSBezierPath(); l.lineWidth = rng.r(1, 2.5)
                l.move(to: CGPoint(x: x0, y: y)); l.line(to: CGPoint(x: x0 - len, y: y))
                hex(0xffffff, rng.r(0.4, 0.95)).setStroke(); l.stroke()
            }
        case "museum":
            for k in 0..<12 {
                let fx = band.minX + bw * CGFloat(k) / 12
                NSGradient(starting: hex(0x8e1027), ending: hex(0x4a0715))!.draw(in: CGRect(x: fx, y: b.minY, width: bw / 12, height: b.height), angle: 0)
            }
            hex(0xc9a24a).setFill(); CGRect(x: band.maxX - 10, y: b.minY, width: 10, height: b.height).fill()
            CGRect(x: band.minX, y: b.minY, width: bw, height: 26).fill()
        case "crime":
            for k in stride(from: -2.0, to: Double(b.height / 90) + 2, by: 1) {
                rotated(at: CGPoint(x: band.midX, y: CGFloat(k) * 90), degrees: -12) {
                    hex(0xf5d90a).setFill(); CGRect(x: -bw, y: -16, width: bw * 2, height: 32).fill()
                    NSAttributedString(string: String(repeating: "DO NOT CROSS · ", count: 8),
                                       attributes: [.font: NSFont.systemFont(ofSize: 15, weight: .black), .foregroundColor: NSColor.black]).draw(at: CGPoint(x: -bw, y: -10))
                }
            }
        default:
            theme.accent.withAlphaComponent(0.5).setFill(); CGRect(x: band.maxX - 6, y: b.minY, width: 6, height: b.height).fill()
        }
        NSGraphicsContext.restoreGraphicsState()
        // the new world's name rides the band
        text(theme.name.lowercased(), center: CGPoint(x: band.midX, y: b.midY), size: 44, color: theme.fg, weight: .heavy, serif: theme.serif)
    }

    /// the how-to card: centred, readable on every theme, fades in, stays, fades out
    func drawIntro(_ L: Layout) {
        guard primary, let at = introAt, introSeconds > 0 else { return }
        let age = Date().timeIntervalSince(at)
        if age > introSeconds { return }
        let a = CGFloat(min(1, age / 0.3, (introSeconds - age) / 0.6))
        var rows: [(String, String)] = []
        if browseMode {
            rows = [("← →", "flip through the worlds"), ("any key", "watch it light up"), ("esc", "close the preview")]
        } else {
            if lockKeyboard { rows.append(("wipe", "every key until it lights up")) }
            if lockTrackpad { rows.append(("sweep", "the whole trackpad")) }
            rows.append(("⌥ ⌥", "double-tap both ⌥ to change world"))
            switch lockMode {
            case .all: rows.append(("⌘ + ⌘", "hold both ⌘ for \(Int(holdSeconds))s to unlock"))
            case .keyboard: rows.append(("done", "click Done, or hold both ⌘, to unlock"))
            case .trackpad: rows.append(("esc", "press esc to unlock"))
            }
        }
        let w: CGFloat = 520, rowH: CGFloat = 46
        let h = 74 + rowH * CGFloat(rows.count) + 18
        let c = CGPoint(x: bounds.midX, y: lockKeyboard || browseMode ? L.kb.midY : L.pad.midY)
        let card = CGRect(x: c.x - w / 2, y: c.y - h / 2, width: w, height: h)
        let p = NSBezierPath(roundedRect: card, xRadius: 22, yRadius: 22)
        theme.bottom.withAlphaComponent(0.96 * a).setFill(); p.fill()
        theme.accent.withAlphaComponent(0.7 * a).setStroke(); p.lineWidth = 2; p.stroke()
        text(browseMode ? "theme preview" : "how it works", center: CGPoint(x: card.midX, y: card.minY + 40), size: 22,
             color: theme.fg.withAlphaComponent(a), weight: .semibold, serif: theme.serif)
        for (n, row) in rows.enumerated() {
            let y = card.minY + 74 + rowH * CGFloat(n) + rowH / 2
            let pill = CGRect(x: card.minX + 34, y: y - 15, width: 92, height: 30)
            theme.accent.withAlphaComponent(0.2 * a).setFill()
            NSBezierPath(roundedRect: pill, xRadius: 8, yRadius: 8).fill()
            text(row.0, center: CGPoint(x: pill.midX, y: y), size: 14, color: theme.accent.withAlphaComponent(a), weight: .bold, mono: true)
            let attr = NSAttributedString(string: row.1, attributes: [.font: NSFont.systemFont(ofSize: 16), .foregroundColor: theme.fg.withAlphaComponent(0.9 * a)])
            attr.draw(at: CGPoint(x: pill.maxX + 18, y: y - attr.size().height / 2))
        }
    }

    func drawResults(clear: Bool = true) {
        if clear { NSColor.clear.setFill(); bounds.fill(using: .copy) }
        guard primary else { return }
        let age = Date().timeIntervalSince(showingResults!)
        let a = CGFloat(age < 0.2 ? age / 0.2 : max(0, 1 - (age - 2.6) / 0.6))
        let r = result()
        let card = CGRect(x: bounds.midX - 270, y: bounds.midY - 160, width: 540, height: 320)
        let p = NSBezierPath(roundedRect: card, xRadius: 22, yRadius: 22)
        theme.bottom.withAlphaComponent(0.95 * a).setFill(); p.fill()
        theme.accent.withAlphaComponent(0.8 * a).setStroke(); p.lineWidth = 2; p.stroke()
        let fg = theme.fg.withAlphaComponent(a)
        text(theme.name.lowercased() + " · cleaned", center: CGPoint(x: card.midX, y: card.minY + 34), size: 14, color: fg.withAlphaComponent(0.6 * a), mono: true)
        text(r.grade, center: CGPoint(x: card.midX, y: card.minY + 100), size: 84, color: theme.accent.withAlphaComponent(a), weight: .black, serif: theme.serif)
        text(r.verdict, center: CGPoint(x: card.midX, y: card.minY + 162), size: 20, color: fg, weight: .semibold, serif: theme.serif)
        var line: [String] = []
        if lockKeyboard { line.append("\(r.keysHit)/\(trackableKeys.count) keys") }
        if lockTrackpad { line.append("trackpad \(Int(padCoverage() * 100))%") }
        if maxCombo >= 4 { line.append("best combo ×\(maxCombo)") }
        text(line.joined(separator: "  ·  "), center: CGPoint(x: card.midX, y: card.minY + 202), size: 14, color: fg.withAlphaComponent(0.75 * a), mono: true)
        var line2 = "+\(r.xp) xp"
        if let s = fullSweepAt { line2 = "full sweep \(String(format: "%.1f", s))s" + (newPB ? " · new best" : "") + "   " + line2 }
        text(line2, center: CGPoint(x: card.midX, y: card.minY + 240), size: 16, color: theme.accent.withAlphaComponent(a), weight: .bold, mono: true)
        text("level, achievements and history: open Wipedown in Raycast", center: CGPoint(x: card.midX, y: card.minY + 286), size: 12, color: fg.withAlphaComponent(0.45 * a), mono: true)
    }
}

// MARK: - preview (renders a sample frame for screenshots; locks nothing)

func renderPreview(to out: String) -> Never {
    started = Date().addingTimeInterval(-41)
    var rng = Seeded(42)
    for i in trackableKeys where previewCard || rng.d() < 0.82 || keys[i].row == 3 {
        hit.insert(i); hitOrder.append(i); firstHit[i] = Date().addingTimeInterval(-5)
    }
    if let e = codeToKey[14] { firstHit[e] = Date().addingTimeInterval(-0.15) }
    for _ in 0..<500 { movePad(Double(rng.r(-60, 60)), Double(rng.r(-40, 40))) }
    rowsCleared.insert(3); banner = ("home row \(theme.hitWord)", Date().addingTimeInterval(-0.6))
    combo = 7; maxCombo = 12; lastNewKeyAt = Date().addingTimeInterval(-0.1)
    if personalBest == nil { personalBest = 52.3 }
    if ProcessInfo.processInfo.environment["WIPEDOWN_INTRO"] != nil { introAt = Date().addingTimeInterval(-1.5); banner = nil; combo = 0 }
    if previewCard { fullSweepAt = 38.4; newPB = true; showingResults = Date().addingTimeInterval(-1) }

    let size = CGSize(width: 2000, height: 1250)
    let view = MapView(frame: CGRect(origin: .zero, size: size)); view.primary = true
    view.statusText = "hold both ⌘ \(Int(holdSeconds))s to unlock  ·  double-tap both ⌥ to change world  ·  auto-unlock in 1m 19s"
    guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width), pixelsHigh: Int(size.height),
                                     bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                     colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { die("preview failed", 1) }
    let ctx = NSGraphicsContext(bitmapImageRep: rep)!
    NSGraphicsContext.saveGraphicsState()
    ctx.cgContext.translateBy(x: 0, y: size.height); ctx.cgContext.scaleBy(x: 1, y: -1)
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx.cgContext, flipped: true)
    if previewCard {                                           // show the card over the map, as on screen
        showingResults = nil; view.draw(view.bounds)
        hex(0x000000, 0.35).setFill(); view.bounds.fill()
        showingResults = Date().addingTimeInterval(-1); view.drawResults(clear: false)
    } else {
        view.draw(view.bounds)
    }
    NSGraphicsContext.restoreGraphicsState()
    guard let png = rep.representation(using: .png, properties: [:]) else { die("preview failed", 1) }
    do { try png.write(to: URL(fileURLWithPath: out)) } catch { die("cannot write \(out)", 1) }
    exit(0)
}

// MARK: - event tap

let callback: CGEventTapCallBack = { _, type, event, _ in
    if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
        if let t = tap { CGEvent.tapEnable(tap: t, enable: true) }   // macOS switched us off: back on
        return Unmanaged.passUnretained(event)
    }
    if finished { return Unmanaged.passUnretained(event) }
    totalEvents += 1
    let isKeyboard = keyboardTypes.contains(type.rawValue)
    var swallow = isKeyboard ? lockKeyboard : lockTrackpad

    switch type {
    case .keyDown:
        let code = event.getIntegerValueField(.keyboardEventKeycode)
        keysDown.insert(code)
        if let i = codeToKey[code] { markKey(i) } else { otherKeyPresses += 1 }
        if lockMode == .trackpad && code == 53 { finish("esc") }
    case .keyUp:
        keysDown.remove(event.getIntegerValueField(.keyboardEventKeycode))
    case .flagsChanged:
        flags = event.flags
        if debugEvents { FileHandle.standardError.write("flags code=\(event.getIntegerValueField(.keyboardEventKeycode)) raw=0x\(String(event.flags.rawValue, radix: 16))\n".data(using: .utf8)!) }
        if let i = codeToKey[event.getIntegerValueField(.keyboardEventKeycode)] { markKey(i) }
    case .mouseMoved, .leftMouseDragged, .rightMouseDragged, .otherMouseDragged:
        padEvents += 1
        movePad(Double(event.getIntegerValueField(.mouseEventDeltaX)), Double(event.getIntegerValueField(.mouseEventDeltaY)))
    case .scrollWheel:
        padEvents += 1
        movePad(-Double(event.getIntegerValueField(.scrollWheelEventPointDeltaAxis2)) * 4,
                -Double(event.getIntegerValueField(.scrollWheelEventPointDeltaAxis1)) * 4)
    case .leftMouseDown, .rightMouseDown, .otherMouseDown:
        padEvents += 1
    default:
        if type.rawValue == 14, let ns = NSEvent(cgEvent: event) {
            if ns.subtype.rawValue == 8 {                       // aux control buttons = media keys
                let keyType = (ns.data1 & 0xFFFF0000) >> 16
                let down = ((ns.data1 & 0xFF00) >> 8) == 0x0A
                if down { cancelAltTaps(); if let i = mediaToKey[keyType] { markKey(i) } else { otherKeyPresses += 1 } }
            } else if lockMode == .keyboard {
                swallow = false                                 // aux mouse buttons: leave the pointer alone
            }
        } else if !isKeyboard {
            padEvents += 1                                      // gestures, pressure, tablet…
        }
    }
    if chordHeld() { if chordSince == nil { chordSince = Date() } } else { chordSince = nil }
    trackAltTaps(type)
    return swallow ? nil : Unmanaged.passUnretained(event)
}

func eventMask() -> CGEventMask {
    if lockMode != .keyboard { return CGEventMask.max }        // all / trackpad: watch everything
    var m: CGEventMask = 0
    for t in keyboardTypes { m |= 1 << CGEventMask(t) }
    return m
}

var instanceLock: Int32 = -1
var sleepAssertion: IOPMAssertionID = 0

func beginSession() {
    // one Wipedown at a time: a second launch (double-pressed hotkey, two commands) exits with 3
    instanceLock = open((pidPath ?? NSTemporaryDirectory() + "wipedown") + ".lock", O_CREAT | O_RDWR, 0o644)
    if instanceLock < 0 || flock(instanceLock, LOCK_EX | LOCK_NB) != 0 { die("already running", 3) }

    if !browseMode {
        guard let t = CGEvent.tapCreate(tap: .cghidEventTap, place: .headInsertEventTap, options: .defaultTap,
                                        eventsOfInterest: eventMask(), callback: callback, userInfo: nil) else {
            die("no Accessibility permission for the app that launched me (System Settings → Privacy & Security → Accessibility)", 1)
        }
        tap = t
    }

    Thread.detachNewThread {                                    // watchdog: input always comes back
        Thread.sleep(forTimeInterval: seconds + 5)
        if let p = pidPath { unlink(p) }
        exit(0)
    }

    if let p = pidPath, !browseMode { try? "\(getpid())".write(toFile: p, atomically: true, encoding: .utf8) }

    IOPMAssertionCreateWithName(kIOPMAssertionTypePreventUserIdleDisplaySleep as CFString,
                                IOPMAssertionLevel(kIOPMAssertionLevelOn), "Wipedown cleaning" as CFString, &sleepAssertion)
}

var overlays: [Overlay] = []

/// The key's id in history. The right-hand shift, ⌘ and option carry a trailing space in their
/// on-screen names; history names them "right shift" etc. so the two sides stay apart.
func logID(_ name: String) -> String {
    let trimmed = name.trimmingCharacters(in: .whitespaces)
    return name.hasSuffix(" ") ? "right " + trimmed : trimmed
}

func writeLog(_ reason: String, _ r: Result) {
    guard let path = logPath else { return }
    let f = ISO8601DateFormatter()
    var entry: [String: Any] = [
        "start": f.string(from: started), "end": f.string(from: Date()),
        "seconds": Int(elapsed().rounded()), "reason": reason, "lock": lockMode.rawValue,
        "overlay": overlayMode.rawValue, "theme": theme.id, "themes": themesSeen, "events": totalEvents,
        "grade": r.grade, "score": (r.score * 1000).rounded() / 1000, "xp": r.xp, "maxCombo": maxCombo,
    ]
    if lockKeyboard {
        entry["keysHit"] = r.keysHit
        entry["keysTotal"] = trackableKeys.count
        entry["hit"] = trackableKeys.filter { hit.contains($0) }.map { logID(keys[$0].name) }
        entry["missed"] = trackableKeys.filter { !hit.contains($0) }.map { logID(keys[$0].name) }
        entry["rowsCleared"] = rowsCleared.sorted().map { rowNames[$0] }
        entry["otherKeyPresses"] = otherKeyPresses
    }
    if let s = fullSweepAt { entry["fullSweepSeconds"] = (s * 10).rounded() / 10; entry["newBest"] = newPB }
    if lockTrackpad {
        entry["trackpadCoverage"] = (padCoverage() * 1000).rounded() / 1000
        entry["trackpadEvents"] = padEvents
    }
    guard let data = try? JSONSerialization.data(withJSONObject: entry, options: [.sortedKeys]),
          let line = String(data: data, encoding: .utf8) else { return }
    if let h = FileHandle(forWritingAtPath: path) {
        h.seekToEndOfFile(); h.write((line + "\n").data(using: .utf8)!); try? h.close()
    } else {
        try? (line + "\n").write(toFile: path, atomically: true, encoding: .utf8)
    }
}

func finish(_ reason: String) {
    if finished { return }
    finished = true
    if let tp = tap { CGEvent.tapEnable(tap: tp, enable: false) }   // input is back from this line on
    IOPMAssertionRelease(sleepAssertion)
    if browseMode { exit(0) }                                   // previews earn nothing and log nothing
    let r = result()
    writeLog(reason, r)
    if let p = pidPath { unlink(p) }
    sound(theme.sounds.sweep == "Hero" && r.grade == "S" ? "Hero" : "Glass", volume: 0.7)
    if overlayMode != .map { exit(0) }
    // results card: click-through, fades out on its own; input already works underneath
    showingResults = Date()
    for o in overlays {
        o.window.ignoresMouseEvents = true
        o.view.subviews.forEach { $0.removeFromSuperview() }
        if !o.view.primary { o.window.orderOut(nil) }
        o.view.needsDisplay = true
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 3.3) { exit(0) }
}

var sigSources: [DispatchSourceSignal] = []

func installSignalHandlers() {
    signal(SIGTERM, SIG_IGN); signal(SIGINT, SIG_IGN)
    sigSources = [SIGTERM, SIGINT].map { sig -> DispatchSourceSignal in
        let s = DispatchSource.makeSignalSource(signal: sig, queue: .main)
        s.setEventHandler { finish("stopped") }
        s.resume()
        return s
    }
}

// MARK: - windows

let app = NSApplication.shared

final class ButtonTarget: NSObject {
    static let shared = ButtonTarget()
    @objc func done() { finish("button") }
}

final class KeyWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

final class Overlay {
    let window: NSWindow
    let view: MapView
    init(screen: NSScreen, primary: Bool) {
        window = KeyWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.level = .screenSaver
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = false
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary]
        window.ignoresMouseEvents = lockMode != .keyboard && !browseMode   // keyboard-only: Done is clickable
        window.acceptsMouseMovedEvents = browseMode
        view = MapView(frame: CGRect(origin: .zero, size: screen.frame.size))
        view.primary = primary
        window.contentView = view
        if lockMode == .keyboard && primary {
            let b = FirstClickButton(title: "Done cleaning", target: ButtonTarget.shared, action: #selector(ButtonTarget.done))
            b.bezelStyle = .rounded
            b.controlSize = .large
            b.sizeToFit()
            b.frame.origin = CGPoint(x: (view.bounds.width - b.frame.width) / 2, y: view.bounds.height - 130)
            view.addSubview(b)
        }
        window.setFrame(screen.frame, display: true)
        window.orderFrontRegardless()
    }
}

func openOverlays() {
    app.setActivationPolicy(.accessory)
    let screens = NSScreen.screens
    let mainScreen = NSScreen.main ?? screens.first
    overlays = screens.map { Overlay(screen: $0, primary: $0 == mainScreen) }

    if let t = tap {
        CFRunLoopAddSource(CFRunLoopGetMain(), CFMachPortCreateRunLoopSource(kCFAllocatorDefault, t, 0), .commonModes)
        CGEvent.tapEnable(tap: t, enable: true)
    }
    sound(theme.sounds.start, volume: 0.6)
    themesSeen = [theme.id]
    introAt = Date()
}

// browse: ← → flip through worlds, any other key lights up on the map, esc closes. nothing is locked.
func stepTheme(_ d: Int) {
    let i = themes.firstIndex(where: { $0.id == theme.id }) ?? 0
    theme = themes[(i + d + themes.count) % themes.count]
    banner = (theme.name.lowercased(), Date())
    sound(theme.sounds.start, volume: 0.5)
}
var browseMonitor: Any?
func startBrowsing() {
    app.activate(ignoringOtherApps: true)
    overlays.first(where: { $0.view.primary })?.window.makeKeyAndOrderFront(nil)
    browseMonitor = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .flagsChanged, .mouseMoved, .scrollWheel]) { e in
        switch e.type {
        case .keyDown:
            if e.keyCode == 53 || (e.modifierFlags.contains(.command) && ["q", "w"].contains(e.charactersIgnoringModifiers ?? "")) {
                finish("browse")
            } else if e.keyCode == 123 { stepTheme(-1) }
            else if e.keyCode == 124 { stepTheme(1) }
            else if let i = codeToKey[Int64(e.keyCode)] { markKey(i) }
        case .flagsChanged:
            if let i = codeToKey[Int64(e.keyCode)] { markKey(i) }
        case .mouseMoved:
            movePad(Double(e.deltaX), Double(e.deltaY))
        case .scrollWheel:
            movePad(-Double(e.scrollingDeltaX) * 4, -Double(e.scrollingDeltaY) * 4)
        default: break
        }
        return nil                                               // keep keys out of other apps (and no beeps)
    }
}

func fmt(_ s: Int) -> String { s >= 60 ? "\(s / 60)m \(String(format: "%02d", s % 60))s" : "\(s)s" }

let dt = 1.0 / 30
func startFrameTimer() {
Timer.scheduledTimer(withTimeInterval: dt, repeats: true) { _ in
    for k in particles.indices {                                 // fixed-step physics for confetti
        particles[k].life += dt
        particles[k].v.dy += 260 * dt
        particles[k].v.dx *= 0.99
        particles[k].p.x += particles[k].v.dx * dt
        particles[k].p.y += particles[k].v.dy * dt
    }
    particles.removeAll { $0.life > $0.maxLife }
    if finished { overlays.first(where: { $0.view.primary })?.view.needsDisplay = true; return }

    let left = max(0, Int((seconds - elapsed()).rounded(.up)))
    if left == 0 { finish("timeout"); return }
    let hold = holdSeconds == holdSeconds.rounded() ? "\(Int(holdSeconds))" : String(format: "%.1f", holdSeconds)
    let unlock = lockMode == .trackpad ? "esc or both ⌘ to unlock" : lockMode == .keyboard ? "click done or hold both ⌘ to unlock" : "hold both ⌘ \(hold)s to unlock"
    let world = overlayMode == .map ? "  ·  double-tap both ⌥ to change world" : ""
    var line = "\(unlock)\(world)  ·  auto-unlock in \(fmt(left))"
    if overlayMode != .map { line = "\(unlock)  ·  auto-unlock in \(fmt(left))  ·  the keyboard game + worlds: Start Wipedown" }
    if browseMode {
        let i = (themes.firstIndex(where: { $0.id == theme.id }) ?? 0) + 1
        line = "← →  browse worlds (\(i)/\(themes.count))  ·  type to try it  ·  esc to close"
    }
    if let last = altTaps.last, overlayMode == .map, !browseMode, Date().timeIntervalSince(last) < 1.0 {
        line = "⌥ ⌥  tap both again to change world"   // the charge meter in the middle shows the window
    }
    if let since = chordSince {
        let p = min(1, Date().timeIntervalSince(since) / holdSeconds)
        if p >= 1 { finish("chord"); return }
        line = "unlocking  " + pipBar(p)
    }
    for o in overlays { o.view.statusText = line; o.view.needsDisplay = true }
}
}

// MARK: - entry

/// Runs one Wipedown session (or a preview / the theme browser) with the arguments documented at the
/// top of this file. Never returns: the session ends with exit().
func engineMain(_ args: [String]) -> Never {
    parseArgs(args)
    buildKeyboard()
    if let out = previewPath { renderPreview(to: out) }
    beginSession()
    installSignalHandlers()
    openOverlays()
    if browseMode { startBrowsing() }
    startFrameTimer()
    app.run()
    exit(0)
}
