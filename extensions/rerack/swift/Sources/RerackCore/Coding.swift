import Foundation

// The on-disk format and the CLI's JSON use global Accessibility coordinates
// in points. CGRect's own Codable representation is a pair of nested arrays.
private struct Rect: Codable {
    let x, y, w, h: CGFloat

    init(_ frame: CGRect) {
        x = frame.origin.x
        y = frame.origin.y
        w = frame.size.width
        h = frame.size.height
    }

    var frame: CGRect { CGRect(x: x, y: y, width: w, height: h) }
}

extension Screen {
    private enum Fields: String, CodingKey { case id, area }

    init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: Fields.self)
        self.init(id: try fields.decode(String.self, forKey: .id),
                  area: try fields.decode(Rect.self, forKey: .area).frame)
    }

    func encode(to encoder: Encoder) throws {
        var fields = encoder.container(keyedBy: Fields.self)
        try fields.encode(id, forKey: .id)
        try fields.encode(Rect(area), forKey: .area)
    }
}

// Decode only the window metadata we use. Extra fields are never copied to
// a new save, a preview, the undo record or CLI output.
extension Slot {
    private enum Fields: String, CodingKey { case bundle, display, rect, space, minimized }

    init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: Fields.self)
        self.init(bundle: try fields.decode(String.self, forKey: .bundle),
                  space: try fields.decodeIfPresent(String.self, forKey: .space) ?? "",
                  display: try fields.decode(String.self, forKey: .display),
                  frame: try fields.decode(Rect.self, forKey: .rect).frame,
                  minimized: try fields.decodeIfPresent(Bool.self, forKey: .minimized) ?? false)
    }

    func encode(to encoder: Encoder) throws {
        var fields = encoder.container(keyedBy: Fields.self)
        try fields.encode(bundle, forKey: .bundle)
        try fields.encode(display, forKey: .display)
        try fields.encode(Rect(frame), forKey: .rect)
        try fields.encode(minimized, forKey: .minimized)
        try fields.encode(space, forKey: .space)
    }
}

extension Layout {
    private enum Fields: String, CodingKey { case displays, windows, apps, workspace }

    init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: Fields.self)
        self.init(screens: try fields.decode([Screen].self, forKey: .displays),
                  windows: try fields.decode([Slot].self, forKey: .windows),
                  apps: try fields.decodeIfPresent([String].self, forKey: .apps) ?? [],
                  workspace: try fields.decodeIfPresent(Bool.self, forKey: .workspace) ?? false)
    }

    func encode(to encoder: Encoder) throws {
        var fields = encoder.container(keyedBy: Fields.self)
        try fields.encode(screens, forKey: .displays)
        try fields.encode(windows, forKey: .windows)
        try fields.encode(apps, forKey: .apps)
        try fields.encode(workspace, forKey: .workspace)
    }
}

extension Journal {
    private enum Fields: String, CodingKey { case before, after, keys }

    init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: Fields.self)
        self.init(before: try fields.decode(Layout.self, forKey: .before),
                  after: try fields.decode(Layout.self, forKey: .after),
                  keys: try fields.decodeIfPresent([WindowKey].self, forKey: .keys) ?? [])
    }
}
