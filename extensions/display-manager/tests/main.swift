import Foundation
import CoreGraphics

func expect(_ actual: CGRect, _ expected: CGRect, _ name: String) {
    precondition(framesMatch(actual, expected, tolerance: 0.01), "\(name): expected \(expected), got \(actual)")
    print("PASS: \(name)")
}
let source = CGRect(x: 0, y: 0, width: 1000, height: 800)
let target = CGRect(x: -2000, y: -100, width: 2000, height: 1200)
let window = CGRect(x: 100, y: 200, width: 400, height: 300)
expect(mappedFrame(window, from: source, to: target, scaleSize: true, keepInside: true),
       CGRect(x: -1800, y: 200, width: 800, height: 450), "scale to negative-origin display")
expect(mappedFrame(window, from: source, to: target, scaleSize: false, keepInside: true),
       CGRect(x: -1800, y: 200, width: 400, height: 300), "preserve absolute size")
expect(mappedFrame(CGRect(x: 900, y: 700, width: 400, height: 300), from: source, to: target, scaleSize: true, keepInside: true),
       CGRect(x: -800, y: 650, width: 800, height: 450), "clamp to bounds")
expect(mappedFrame(CGRect(x: 0, y: 0, width: 3000, height: 2000), from: source, to: target, scaleSize: false, keepInside: true),
       target, "oversized window")
expect(mappedFrame(window, from: source, to: source, scaleSize: true, keepInside: false), window, "identity")
expect(mappedFrame(CGRect(x: 900, y: 700, width: 400, height: 300), from: source, to: target, scaleSize: true, keepInside: false),
       CGRect(x: -200, y: 950, width: 800, height: 450), "unclamped mapping")
precondition(overlapArea(CGRect(x: -50, y: 0, width: 100, height: 100), source) == 5000)
print("PASS: overlap area")
precondition(overlapArea(CGRect(x: -200, y: 0, width: 100, height: 100), source) == 0)
print("PASS: non-overlapping area")
expect(mappedFrame(window, from: source, to: target, scaleSize: false, keepInside: true, relativePosition: false),
       CGRect(x: -1200, y: 350, width: 400, height: 300), "center without proportional position")
let portrait = CGRect(x: 1200, y: -1000, width: 800, height: 1400)
expect(mappedFrame(window, from: source, to: portrait, scaleSize: true, keepInside: true),
       CGRect(x: 1280, y: -650, width: 320, height: 525), "portrait display above primary")
expect(mappedFrame(window, from: .zero, to: target, scaleSize: true, keepInside: true), window, "reject zero source area")
precondition(!validFrame(CGRect(x: CGFloat.nan, y: 0, width: 100, height: 100)))
print("PASS: reject non-finite geometry")
precondition(clampedOrigin(CGPoint(x: -1000, y: 500), size: CGSize(width: 3000, height: 2000), within: target) == target.origin)
print("PASS: keep oversized app window top-left accessible")
// Exercise all geometry preferences against portrait, negative and fractional work areas.
for destination in [target, portrait, CGRect(x: -999.5, y: 25.5, width: 777.5, height: 999.5)] {
    for scale in [true, false] {
        for relative in [true, false] {
            for x in stride(from: -1000, through: 2000, by: 100) {
                let result = mappedFrame(CGRect(x: x, y: x, width: 500, height: 400), from: source, to: destination,
                                         scaleSize: scale, keepInside: true, relativePosition: relative)
                precondition(validFrame(result))
                precondition(result.minX >= destination.minX - 0.5 && result.maxX <= destination.maxX + 1)
                precondition(result.minY >= destination.minY - 0.5 && result.maxY <= destination.maxY + 1)
            }
        }
    }
}
print("PASS: 372 geometry preference/bounds combinations")

let fullDisplay = CGRect(x: 0, y: 0, width: 1000, height: 800)
let usableDisplay = CGRect(x: 0, y: 25, width: 1000, height: 725)
precondition(isLikelyNativeFullscreen(fullDisplay, bounds: fullDisplay, workArea: usableDisplay))
print("PASS: exclude distinct native-fullscreen-like geometry")
precondition(!isLikelyNativeFullscreen(usableDisplay, bounds: fullDisplay, workArea: usableDisplay))
print("PASS: keep ordinary maximized windows eligible")
precondition(!isLikelyNativeFullscreen(fullDisplay, bounds: fullDisplay, workArea: fullDisplay))
print("PASS: keep maximized windows eligible with auto-hidden system UI")
precondition(!isLikelyNativeFullscreen(window, bounds: fullDisplay, workArea: usableDisplay))
print("PASS: retain ordinary window geometry")
precondition(!isLikelyNativeFullscreen(fullDisplay, bounds: fullDisplay, workArea: .zero))
print("PASS: reject invalid work area in fullscreen heuristic")
let visibilityFrame = CGRect(x: 0, y: 0, width: 100, height: 100)
precondition(exposedRegions(of: visibilityFrame, behind: [visibilityFrame]).isEmpty)
print("PASS: fully occluded window has no exposed hit point")
let visiblePieces = exposedRegions(of: visibilityFrame, behind: [CGRect(x: 25, y: 25, width: 50, height: 50)])
precondition(visiblePieces.reduce(0) { $0 + $1.width * $1.height } == 7500)
precondition(visiblePieces.allSatisfy { overlapArea($0, CGRect(x: 25, y: 25, width: 50, height: 50)) == 0 })
print("PASS: partial occlusion preserves only exposed areas")
precondition(exposedRegions(of: visibilityFrame, behind: [CGRect(x: -100, y: -100, width: 10, height: 10)]) == [visibilityFrame])
print("PASS: unrelated negative-origin occluder does not alter hit regions")
precondition(exposedRegions(of: .zero, behind: []).isEmpty)
print("PASS: invalid viewport produces no hit point")

let roundTripFrame = CGRect(x: 200, y: 120, width: 900, height: 600)
let roundTripSource = CGRect(x: 0, y: 30, width: 3008, height: 1662)
let roundTripTarget = CGRect(x: -2056, y: 221, width: 2056, height: 1290)
var repeated = roundTripFrame
for _ in 0..<20 {
    repeated = mappedFrame(repeated, from: roundTripSource, to: roundTripTarget, scaleSize: true, keepInside: true)
    repeated = mappedFrame(repeated, from: roundTripTarget, to: roundTripSource, scaleSize: true, keepInside: true)
}
precondition(abs(repeated.width - roundTripFrame.width) <= 1 && abs(repeated.height - roundTripFrame.height) <= 1)
print("PASS: repeated monitor round trips do not accumulate size truncation")
