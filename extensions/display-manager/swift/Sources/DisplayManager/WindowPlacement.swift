import Foundation
import CoreGraphics

// A placement keeps the source intent separate from the size an app accepts.
// This lets verification re-center a constrained window using its actual size.
struct WindowPlacement: Sendable {
    let sourceFrame: CGRect
    let sourceArea: CGRect
    let targetArea: CGRect
    let scaleSize: Bool
    let keepInside: Bool
    let relativePosition: Bool

    var isMaximized: Bool { framesMatch(sourceFrame, sourceArea, tolerance: 6) }
    var centeredX: Bool { !relativePosition || isMaximized || abs(sourceFrame.midX - sourceArea.midX) <= 6 }
    var centeredY: Bool { !relativePosition || isMaximized || abs(sourceFrame.midY - sourceArea.midY) <= 6 }

    var requestedFrame: CGRect {
        guard validFrame(sourceFrame), validFrame(sourceArea), validFrame(targetArea) else { return sourceFrame }
        if isMaximized { return targetArea }
        var size = sourceFrame.size
        if scaleSize {
            size.width *= targetArea.width / sourceArea.width
            size.height *= targetArea.height / sourceArea.height
        }
        size.width = max(1, size.width.rounded())
        size.height = max(1, size.height.rounded())
        if keepInside {
            size.width = min(size.width, targetArea.width)
            size.height = min(size.height, targetArea.height)
        }
        return frame(forActualSize: size)
    }

    func frame(forActualSize size: CGSize) -> CGRect {
        guard validFrame(sourceArea), validFrame(targetArea) else { return sourceFrame }
        let x = centeredX ? targetArea.midX - size.width / 2 :
            targetArea.minX + (sourceFrame.minX - sourceArea.minX) / sourceArea.width * targetArea.width
        let y = centeredY ? targetArea.midY - size.height / 2 :
            targetArea.minY + (sourceFrame.minY - sourceArea.minY) / sourceArea.height * targetArea.height
        let point = CGPoint(x: x, y: y)
        let origin = keepInside || isMaximized ? clampedOrigin(point, size: size, within: targetArea) : point
        return CGRect(origin: origin, size: size)
    }

    func fits(_ frame: CGRect, tolerance: CGFloat = 2) -> Bool {
        validFrame(frame) && frame.minX >= targetArea.minX - tolerance && frame.minY >= targetArea.minY - tolerance &&
        frame.maxX <= targetArea.maxX + tolerance && frame.maxY <= targetArea.maxY + tolerance
    }
}
