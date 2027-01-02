import AppKit
import QuartzCore

/// Rule-of-thirds grid. Vertical and horizontal lines toggle independently.
final class GridLayer: CAShapeLayer {
    var showsVertical = false { didSet { redraw() } }
    var showsHorizontal = false { didSet { redraw() } }

    override init() {
        super.init()
        configure()
    }

    override init(layer: Any) {
        super.init(layer: layer)
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        configure()
    }

    private func configure() {
        fillColor = nil
        strokeColor = NSColor.white.withAlphaComponent(0.85).cgColor
        lineWidth = 1
        // Dark halo keeps the lines readable over bright video.
        shadowColor = NSColor.black.cgColor
        shadowOpacity = 0.7
        shadowRadius = 1
        shadowOffset = .zero
        actions = ["path": NSNull(), "bounds": NSNull(), "position": NSNull()]
    }

    override func layoutSublayers() {
        super.layoutSublayers()
        redraw()
    }

    func redraw() {
        let path = CGMutablePath()
        let size = bounds.size
        if size.width > 0, size.height > 0 {
            for third in [1.0, 2.0] {
                if showsVertical {
                    let x = (size.width * third / 3).rounded() + 0.5
                    path.move(to: CGPoint(x: x, y: 0))
                    path.addLine(to: CGPoint(x: x, y: size.height))
                }
                if showsHorizontal {
                    let y = (size.height * third / 3).rounded() + 0.5
                    path.move(to: CGPoint(x: 0, y: y))
                    path.addLine(to: CGPoint(x: size.width, y: y))
                }
            }
        }
        self.path = path
    }
}
