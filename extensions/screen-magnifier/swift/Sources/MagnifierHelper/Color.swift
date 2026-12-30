// Sampling the color under the cursor and formatting it from a template such
// as "#{HEX}" or "oklch({L%} {C} {H})". The template presets live in the
// extension (src/magnifier.ts); the placeholders are listed in `formatted`.

import AppKit
import CoreImage

struct SampledColor {
    /// Extended linear sRGB: wide-gamut colors fall outside 0...1 instead of being clipped.
    let r: Double, g: Double, b: Double

    var cgColor: CGColor {
        CGColor(colorSpace: CGColorSpace(name: CGColorSpace.extendedLinearSRGB)!, components: [r, g, b, 1])!
    }

    func formatted(_ template: String) -> String {
        // sRGB-based formats are clamped to the sRGB gamut, as color pickers do.
        let sr = clamp01(srgbEncode(r)), sg = clamp01(srgbEncode(g)), sb = clamp01(srgbEncode(b))
        let r8 = Int((sr * 255).rounded()), g8 = Int((sg * 255).rounded()), b8 = Int((sb * 255).rounded())

        let mx = max(sr, sg, sb), mn = min(sr, sg, sb), d = mx - mn
        var hue = 0.0
        if d > 0 {
            if mx == sr { hue = (sg - sb) / d } else if mx == sg { hue = (sb - sr) / d + 2 } else { hue = (sr - sg) / d + 4 }
            hue *= 60
            if hue < 0 { hue += 360 }
        }
        let lightness = (mx + mn) / 2
        let hslSat = d == 0 ? 0 : d / (1 - abs(2 * lightness - 1))
        let hsbSat = mx == 0 ? 0 : d / mx

        // OKLab / OKLCH and Display P3 keep the full gamut.
        let lab = oklab
        let chroma = (lab.a * lab.a + lab.b * lab.b).squareRoot()
        var okHue = chroma < 0.0001 ? 0 : atan2(lab.b, lab.a) * 180 / .pi
        if okHue < 0 { okHue += 360 }
        let p3 = displayP3

        let hex = String(format: "%02x%02x%02x", r8, g8, b8)
        let values: [String: String] = [
            "hex": hex,
            "HEX": hex.uppercased(),
            "r": "\(r8)", "g": "\(g8)", "b": "\(b8)",
            "rf": num(sr, 3), "gf": num(sg, 3), "bf": num(sb, 3),
            "h": num(hue, 0), "s": num(hslSat * 100, 0), "l": num(lightness * 100, 0),
            "hb": num(hue, 0), "sb": num(hsbSat * 100, 0), "bb": num(mx * 100, 0),
            "L": num(lab.l, 3), "L%": num(lab.l * 100, 1) + "%", "C": num(chroma, 3), "H": num(okHue, 0),
            "okA": num(lab.a, 3), "okB": num(lab.b, 3),
            "p3r": num(p3.r, 3), "p3g": num(p3.g, 3), "p3b": num(p3.b, 3),
        ]

        var out = template
        for (key, value) in values {
            out = out.replacingOccurrences(of: "{\(key)}", with: value)
        }
        return out
    }

    // Björn Ottosson's linear sRGB -> OKLab.
    private var oklab: (l: Double, a: Double, b: Double) {
        let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return (
            0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
        )
    }

    // Linear sRGB -> linear Display P3, then the sRGB transfer curve (P3 uses the same one).
    private var displayP3: (r: Double, g: Double, b: Double) {
        (
            srgbEncode(0.8224621 * r + 0.1775380 * g),
            srgbEncode(0.0331941 * r + 0.9668058 * g),
            srgbEncode(0.0170827 * r + 0.0723974 * g + 0.9105199 * b)
        )
    }
}

/// One copied color in the Recent Colors file, which the extension reads (src/recent-colors.tsx).
struct HistoryEntry: Codable {
    let r: Double, g: Double, b: Double
    /// Milliseconds since 1970, as JavaScript dates use.
    let date: Double
}

/// Every change to the history goes through here, from the lens and from Recent Colors
/// (`removeFromHistory`, `clearHistory`). The lock keeps the two from overwriting each
/// other's changes, and a file that can't be read is left alone instead of replaced.
func updateHistory(file: String, _ change: (inout [HistoryEntry]) -> Void) throws {
    try withHistoryLock(file: file) {
        let url = URL(fileURLWithPath: file)
        var entries = FileManager.default.fileExists(atPath: file)
            ? try JSONDecoder().decode([HistoryEntry].self, from: Data(contentsOf: url))
            : []
        change(&entries)
        try JSONEncoder().encode(entries).write(to: url, options: .atomic)
    }
}

func withHistoryLock(file: String, _ body: () throws -> Void) throws {
    let lock = open(file + ".lock", O_CREAT | O_RDWR, 0o644)
    guard lock >= 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
    defer { close(lock) }
    flock(lock, LOCK_EX)
    try body()
}

/// Adds a copied color to the front of the history, keeping the last 50. Copying
/// the same color again moves it to the front instead of adding it twice in a row.
func addToHistory(_ color: SampledColor, file: String) {
    try? updateHistory(file: file) { entries in
        // Exact values, not HEX: wide-gamut colors can share a HEX and still differ.
        if let first = entries.first, first.r == color.r, first.g == color.g, first.b == color.b {
            entries.removeFirst()
        }
        entries.insert(HistoryEntry(r: color.r, g: color.g, b: color.b, date: Date().timeIntervalSince1970 * 1000), at: 0)
        entries = Array(entries.prefix(50))
    }
}

private func srgbEncode(_ x: Double) -> Double {
    let a = abs(x)
    let encoded = a <= 0.0031308 ? 12.92 * a : 1.055 * pow(a, 1 / 2.4) - 0.055
    return x < 0 ? -encoded : encoded
}

private func clamp01(_ x: Double) -> Double { min(max(x, 0), 1) }

/// Rounds to `places` decimals and drops trailing zeros: 0.180 -> "0.18", 252.0 -> "252".
private func num(_ x: Double, _ places: Int) -> String {
    var s = String(format: "%.\(places)f", x)
    if s.contains(".") {
        while s.hasSuffix("0") { s.removeLast() }
        if s.hasSuffix(".") { s.removeLast() }
    }
    return s == "-0" ? "0" : s
}

extension CIContext {
    /// Reads one pixel of `image` (pixel coordinates, bottom-left origin) as extended linear sRGB.
    func sampleColor(in image: CIImage, atPixel point: CGPoint) -> SampledColor? {
        let extent = image.extent
        guard extent.width >= 1, extent.height >= 1 else { return nil }
        let x = min(max(point.x.rounded(.down), extent.minX), extent.maxX - 1)
        let y = min(max(point.y.rounded(.down), extent.minY), extent.maxY - 1)

        var pixel = [Float](repeating: 0, count: 4)
        pixel.withUnsafeMutableBytes { buffer in
            render(
                image, toBitmap: buffer.baseAddress!, rowBytes: 16,
                bounds: CGRect(x: x, y: y, width: 1, height: 1),
                format: .RGBAf, colorSpace: CGColorSpace(name: CGColorSpace.extendedLinearSRGB)
            )
        }
        return SampledColor(r: Double(pixel[0]), g: Double(pixel[1]), b: Double(pixel[2]))
    }
}
