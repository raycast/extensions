import AppKit
import RaycastSwiftMacros

/// Draws the month grid. Pure drawing, so it never asks for calendar access.
///
/// stdin: {"outDir": String, "scale": Int, "dark": Bool,
///         "weekNumbers": [Int],                                                         // one per row
///         "cells": [{"day": Int, "inMonth": Bool, "today": Bool, "dots": ["#RRGGBB"]}],   // whole weeks
///         "renders": [{"selected": Int, "file": String}]}                                 // cell index
@raycast func renderMonth() {
    struct Cell: Decodable { let day: Int; let inMonth: Bool; let today: Bool; let dots: [String] }
    struct Render: Decodable { let selected: Int; let file: String }
    struct Spec: Decodable {
        let outDir: String; let scale: Int; let dark: Bool
        let weekNumbers: [Int]; let cells: [Cell]; let renders: [Render]
    }

    let input = FileHandle.standardInput.readDataToEndOfFile()
    guard let spec = try? JSONDecoder().decode(Spec.self, from: input),
          !spec.cells.isEmpty, spec.cells.count % 7 == 0 else {
        emit(["ok": false, "error": "usage", "message": "renderMonth expects a JSON spec on stdin"], exit: 64)
    }

    func rgb(_ hex: String) -> (CGFloat, CGFloat, CGFloat) {
        var v: UInt64 = 0
        Scanner(string: hex.replacingOccurrences(of: "#", with: "")).scanHexInt64(&v)
        return (CGFloat((v >> 16) & 0xFF) / 255, CGFloat((v >> 8) & 0xFF) / 255, CGFloat(v & 0xFF) / 255)
    }

    // Geometry in points; MUST match GRID_GEOMETRY in src/detail-layout.ts. Rendered at `scale`x
    // with matching DPI, so it displays at point size. The grid sits in Raycast's
    // short markdown box above metadata: as wide as the metadata rows, shorter rows, no title.
    let weekColW: CGFloat = 18, cellW: CGFloat = (433 - 18) / 7
    let headerH: CGFloat = 14, cellH: CGFloat = 26, bottomPad: CGFloat = 2
    // The today ring and the selected disc hold the number and its dots (up to four), as in
    // Fantastical, and stay 1 pt clear of the next row's circle. Centres are below the row top.
    let circle: CGFloat = 25, circleOffset: CGFloat = 13
    // Number and dots sit so the space above them in the circle matches the space below.
    let numOffset: CGFloat = 10.35, dotOffset: CGFloat = 18.15
    let dot: CGFloat = 3.25, dotGap: CGFloat = 1.5
    let weeks = spec.cells.count / 7
    let width = weekColW + cellW * 7
    let height = headerH + cellH * CGFloat(weeks) + bottomPad
    let scale = max(1, min(spec.scale, 4))

    let primary = spec.dark ? NSColor(white: 1, alpha: 0.92) : NSColor(white: 0.08, alpha: 1)
    let secondary = spec.dark ? NSColor(white: 1, alpha: 0.38) : NSColor(white: 0, alpha: 0.34)
    let faint = spec.dark ? NSColor(white: 1, alpha: 0.28) : NSColor(white: 0, alpha: 0.26)
    // The selected day is a solid disc in the text color (black on light, white on dark) with the
    // number knocked out, so it stands out from everything else in the grid.
    let selectedFill = spec.dark ? NSColor(white: 0.92, alpha: 1) : NSColor(white: 0.08, alpha: 1)
    let selectedText = spec.dark ? NSColor(white: 0.08, alpha: 1) : NSColor.white
    let todayRed = NSColor(srgbRed: 1.0, green: 0.23, blue: 0.19, alpha: 1) // system red
    let todayRing: CGFloat = 1.5

    let numberSize: CGFloat = 12
    let numberFont = NSFont.monospacedDigitSystemFont(ofSize: numberSize, weight: .regular)
    let numberBold = NSFont.monospacedDigitSystemFont(ofSize: numberSize, weight: .semibold)
    let headerFont = NSFont.systemFont(ofSize: 10, weight: .semibold)
    let weekFont = NSFontManager.shared.convert(NSFont.monospacedDigitSystemFont(ofSize: 10, weight: .regular),
                                                toHaveTrait: .italicFontMask)
    let weekdays = ["S", "M", "T", "W", "T", "F", "S"]

    func draw(_ s: String, font: NSFont, color: NSColor, cx: CGFloat? = nil, x: CGFloat? = nil, cy: CGFloat) {
        let str = NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: color])
        let sz = str.size()
        str.draw(at: NSPoint(x: x ?? ((cx ?? 0) - sz.width / 2), y: cy - sz.height / 2))
    }

    try? FileManager.default.createDirectory(atPath: spec.outDir, withIntermediateDirectories: true)
    var written = 0
    let lock = NSLock()

    // Images are independent, so draw + PNG-encode them in parallel. Each iteration owns its
    // bitmap and graphics context; NSGraphicsContext.current is per-thread.
    DispatchQueue.concurrentPerform(iterations: spec.renders.count) { n in
        let render = spec.renders[n]
        guard let rep = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: Int(width * CGFloat(scale)), pixelsHigh: Int(height * CGFloat(scale)),
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
        ) else { return }
        rep.size = NSSize(width: width, height: height) // sets DPI to 72 * scale

        NSGraphicsContext.saveGraphicsState()
        guard let ctx = NSGraphicsContext(bitmapImageRep: rep) else { NSGraphicsContext.restoreGraphicsState(); return }
        NSGraphicsContext.current = ctx
        // Bitmap contexts are unflipped; convert top-based y as we go.
        func y(_ top: CGFloat) -> CGFloat { height - top }

        for (i, w) in weekdays.enumerated() {
            draw(w, font: headerFont, color: secondary,
                 cx: weekColW + cellW * (CGFloat(i) + 0.5), cy: y(headerH / 2))
        }

        for row in 0..<weeks where row < spec.weekNumbers.count {
            let top = headerH + CGFloat(row) * cellH
            draw(String(spec.weekNumbers[row]), font: weekFont, color: faint, x: 0, cy: y(top + numOffset))
        }

        for (i, cell) in spec.cells.enumerated() {
            let col = CGFloat(i % 7), row = CGFloat(i / 7)
            let cx = weekColW + cellW * (col + 0.5)
            let top = headerH + row * cellH
            let numCY = top + numOffset
            let isSelected = i == render.selected

            // Today: a red ring and red number; selected: a filled disc; selected today: a red disc.
            // The circle holds the number and its dots, so they read as one day.
            let discCY = top + circleOffset
            let disc = NSRect(x: cx - circle / 2, y: y(discCY) - circle / 2, width: circle, height: circle)
            if isSelected {
                (cell.today ? todayRed : selectedFill).setFill()
                NSBezierPath(ovalIn: disc).fill()
            } else if cell.today {
                let ring = NSBezierPath(ovalIn: disc.insetBy(dx: todayRing / 2, dy: todayRing / 2))
                ring.lineWidth = todayRing
                todayRed.setStroke()
                ring.stroke()
            }

            let textColor: NSColor = isSelected ? (cell.today ? .white : selectedText)
                : cell.today ? todayRed : (cell.inMonth ? primary : secondary)
            draw(String(cell.day), font: (cell.today || isSelected) ? numberBold : numberFont,
                 color: textColor, cx: cx, cy: y(numCY))

            let dots = Array(cell.dots.prefix(4))
            if !dots.isEmpty {
                let total = CGFloat(dots.count) * dot + CGFloat(dots.count - 1) * dotGap
                var x = cx - total / 2
                let dotCY = top + dotOffset
                let alpha: CGFloat = cell.inMonth ? 1 : 0.45
                for hex in dots {
                    let (r, g, b) = rgb(hex)
                    let rect = NSRect(x: x, y: y(dotCY) - dot / 2, width: dot, height: dot)
                    // On the selected disc a calendar color could vanish into the fill (navy on
                    // black): its dots take the number's color instead, like the number itself.
                    if isSelected {
                        textColor.setFill()
                        NSBezierPath(ovalIn: rect).fill()
                        x += dot + dotGap
                        continue
                    }
                    // Calendars colored near the background (e.g. #F0F0F0 on light) would vanish:
                    // draw those as a hollow ring in the secondary text color instead.
                    let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
                    if spec.dark ? lum < 0.12 : lum > 0.85 {
                        let ring = NSBezierPath(ovalIn: rect.insetBy(dx: 0.5, dy: 0.5))
                        ring.lineWidth = 1
                        secondary.withAlphaComponent(secondary.alphaComponent * 1.6 * alpha).setStroke()
                        ring.stroke()
                    } else {
                        NSColor(srgbRed: r, green: g, blue: b, alpha: alpha).setFill()
                        NSBezierPath(ovalIn: rect).fill()
                    }
                    x += dot + dotGap
                }
            }
        }

        NSGraphicsContext.restoreGraphicsState()
        let path = (spec.outDir as NSString).appendingPathComponent(render.file)
        if let png = rep.representation(using: .png, properties: [:]),
           (try? png.write(to: URL(fileURLWithPath: path), options: .atomic)) != nil {
            lock.lock(); written += 1; lock.unlock()
        }
    }
    emit(["ok": true, "written": written, "width": width, "height": height], exit: 0)
}
