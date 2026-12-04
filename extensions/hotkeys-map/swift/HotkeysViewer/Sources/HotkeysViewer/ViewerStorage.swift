import Foundation

enum ViewerError: LocalizedError {
    case invalid(String)

    var errorDescription: String? {
        switch self {
        case .invalid(let message): return message
        }
    }
}

enum ViewerStorage {
    static let byteLimit = 5 * 1024 * 1024
    static let directory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("RaycastHotkeysMap", isDirectory: true)

    private static func bindings(_ value: Any?) -> Bool {
        guard let rows = value as? [[String: Any]] else { return false }
        return rows.allSatisfy { row in
            row["title"] is String && row["combo"] is String && row["key"] is String && row["mods"] is [String]
        }
    }

    private static func dictionary(_ data: Data) throws -> [String: Any] {
        guard data.count <= byteLimit,
              let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw ViewerError.invalid("Expected a JSON object of at most 5 MiB.")
        }
        // Older snapshots can omit fields. Check the ones the page will hydrate.
        for (key, value) in object {
            let valid: Bool
            switch key {
            case "hotkeys": valid = bindings(value)
            case "groups":
                valid = (value as? [String: [String: Any]])?.values.allSatisfy { $0["name"] is String } == true
            case "aliases":
                valid = (value as? [[String: Any]])?.allSatisfy { $0["alias"] is String && $0["title"] is String } == true
            case "customApps":
                valid = (value as? [String: [String: Any]])?.values.allSatisfy { $0["name"] is String && bindings($0["hotkeys"]) } == true
            case "hiddenApps", "ignoredConflicts": valid = value is [String]
            case "customTitles", "customHkGroups": valid = value is [String: String]
            case "hyperKeyPhysical": valid = value is String
            case "raycast_mcp_cfg_v1": valid = false
            default: continue
            }
            guard valid else { throw ViewerError.invalid("Invalid snapshot field: " + key.prefix(64)) }
        }
        return object
    }

    static func startupScript(at url: URL) throws -> String {
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        let state = try dictionary(file.read(upToCount: byteLimit + 1) ?? Data())
        let json = try JSONSerialization.data(withJSONObject: state)
        let literal = try JSONSerialization.data(withJSONObject: String(decoding: json, as: UTF8.self), options: .fragmentsAllowed)
        return "window.__PERSISTED_STATE = JSON.parse(" + String(decoding: literal, as: UTF8.self) + ");"
    }

    static func save(_ json: String, to url: URL) throws {
        guard json.utf8.count <= byteLimit else { throw ViewerError.invalid("File exceeds 5 MiB.") }
        let object = try dictionary(Data(json.utf8))
        if url.lastPathComponent == "hotkeys.json",
           !(object["groups"] is [String: Any] && object["hotkeys"] is [Any]) {
            throw ViewerError.invalid("Expected groups and hotkeys in the snapshot.")
        }
        let data = try JSONSerialization.data(withJSONObject: object, options: [.withoutEscapingSlashes, .sortedKeys])
        guard data.count <= byteLimit else { throw ViewerError.invalid("File exceeds 5 MiB.") }
        let directory = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        // mkstemp creates a sibling file with mode 0600 before any data is written.
        var path = Array(directory.appendingPathComponent(".snapshot.XXXXXX").path.utf8CString)
        let fd = mkstemp(&path)
        guard fd >= 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
        defer { unlink(path) }
        let file = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        try file.write(contentsOf: data)
        try file.close()
        guard rename(path, url.path) == 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
    }
}
