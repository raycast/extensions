import Darwin
import Foundation

private func storageError(_ message: String) -> RerackError { RerackError(message, code: 1) }

private struct LayoutFile: Codable {
    let version: Int
    let layout: Layout
}

private struct JournalFile: Codable {
    let version: Int
    let journal: Journal
}

// Keep each directory open while using it. All child operations are relative
// to the checked descriptor, even if a path changes during a restore.
private final class Directory {
    let fd: Int32
    private static let limit = 4 * 1024 * 1024

    init?(parent: Int32, name: String, create: Bool, checkPermissions: Bool = true) throws {
        let flags = O_RDONLY | O_CLOEXEC | O_DIRECTORY | O_NOFOLLOW
        var directory = openat(parent, name, flags)
        if directory < 0, create, errno == ENOENT {
            guard mkdirat(parent, name, 0o700) == 0 || errno == EEXIST else {
                throw storageError("Cannot create the Rerack data folder.")
            }
            directory = openat(parent, name, flags)
        }
        guard directory >= 0 else {
            if !create && errno == ENOENT { return nil }
            throw storageError("Cannot open the Rerack data folder safely.")
        }
        var info = stat()
        if checkPermissions && (fstat(directory, &info) != 0 || info.st_uid != geteuid() || info.st_mode & 0o077 != 0) {
            close(directory)
            throw storageError("Rerack data folders must be private and owned by you.")
        }
        fd = directory
    }

    deinit { close(fd) }

    static func base(_ path: String, create: Bool) throws -> Directory? {
        var components = path.split(separator: "/").map(String.init)
        guard path.hasPrefix("/"), !components.isEmpty, !path.utf8.contains(0),
              !components.contains("."), !components.contains("..") else {
            throw RerackError("Set RERACK_HOME to an absolute, private folder.")
        }
        // macOS exposes temporary files via the system aliases /tmp and /var.
        if components.first == "tmp" || components.first == "var" { components.insert("private", at: 0) }
        var parent = try Directory(parent: AT_FDCWD, name: "/", create: false, checkPermissions: false)
        for (index, component) in components.enumerated() {
            guard let current = parent else { return nil }
            parent = try Directory(parent: current.fd, name: component, create: create,
                                   checkPermissions: index == components.count - 1)
        }
        return parent
    }

    func names() throws -> [String] {
        let copy = dup(fd)
        guard copy >= 0 else { throw storageError("Cannot list layouts.") }
        guard let entries = fdopendir(copy) else {
            close(copy)
            throw storageError("Cannot list layouts.")
        }
        defer { closedir(entries) }
        var names: [String] = []
        while true {
            errno = 0
            guard let entry = readdir(entries) else {
                if errno != 0 { throw storageError("Cannot list layouts.") }
                return names.sorted()
            }
            let file = withUnsafeBytes(of: entry.pointee.d_name) {
                String(decoding: $0.prefix(Int(entry.pointee.d_namlen)), as: UTF8.self)
            }
            guard file.hasSuffix(".json") else { continue }
            let name = String(file.dropLast(5))
            var info = stat()
            if Store.validName(name), fstatat(fd, file, &info, AT_SYMLINK_NOFOLLOW) == 0,
               info.st_mode & S_IFMT == S_IFREG {
                names.append(name)
            }
        }
    }

    private func isPrivateFile(_ info: stat) -> Bool {
        info.st_mode & S_IFMT == S_IFREG && info.st_nlink == 1
            && info.st_uid == geteuid() && info.st_mode & 0o077 == 0
    }

    private func exists(_ file: String) throws -> Bool {
        var info = stat()
        if fstatat(fd, file, &info, AT_SYMLINK_NOFOLLOW) != 0 {
            if errno == ENOENT { return false }
            throw storageError("Cannot inspect \(file).")
        }
        guard isPrivateFile(info) else { throw storageError("Cannot safely access \(file).") }
        return true
    }

    func read<T: Decodable>(_ type: T.Type, file: String) throws -> T? {
        guard try exists(file) else { return nil }
        let source = openat(fd, file, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK)
        guard source >= 0 else { throw storageError("Cannot open \(file).") }
        let handle = FileHandle(fileDescriptor: source, closeOnDealloc: true)
        defer { try? handle.close() }
        var before = stat(), after = stat()
        guard fstat(source, &before) == 0, isPrivateFile(before),
              before.st_size > 0, before.st_size <= Self.limit,
              let data = try? handle.read(upToCount: Self.limit + 1), data.count == before.st_size,
              fstatat(fd, file, &after, AT_SYMLINK_NOFOLLOW) == 0, isPrivateFile(after),
              before.st_dev == after.st_dev, before.st_ino == after.st_ino, before.st_size == after.st_size,
              before.st_ctimespec.tv_sec == after.st_ctimespec.tv_sec,
              before.st_ctimespec.tv_nsec == after.st_ctimespec.tv_nsec,
              let value = try? JSONDecoder().decode(type, from: data)
        else { throw storageError("Invalid or unreadable \(file).") }
        return value
    }

    func write<T: Encodable>(_ value: T, file: String, overwrite: Bool) throws {
        if try exists(file), !overwrite {
            throw RerackError("'\(file.dropLast(5))' already exists. Choose a different name or replace the saved layout.")
        }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        guard let data = try? encoder.encode(value), data.count <= Self.limit else {
            throw storageError("Invalid or oversized \(file).")
        }
        let temporary = "." + UUID().uuidString
        let staging = openat(fd, temporary, O_WRONLY | O_CLOEXEC | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600)
        guard staging >= 0 else { throw storageError("Cannot create a temporary file.") }
        defer { unlinkat(fd, temporary, 0) }
        let handle = FileHandle(fileDescriptor: staging, closeOnDealloc: true)
        do {
            try handle.write(contentsOf: data)
            try handle.synchronize()
            try handle.close()
        } catch { throw storageError("Cannot write \(file).") }
        let flags = overwrite ? UInt32(0) : UInt32(RENAME_EXCL)
        guard renameatx_np(fd, temporary, fd, file, flags) == 0 else {
            throw storageError("Cannot save \(file).")
        }
        _ = fsync(fd)
    }

    func remove(_ file: String) throws {
        guard try exists(file), unlinkat(fd, file, 0) == 0 else { throw storageError("Cannot delete \(file).") }
    }
}

final class Store {
    private let root: Directory?
    private let writing: Bool
    let simulated: Bool

    init(simulated: Bool, writing: Bool, base: String? = nil) throws {
        self.simulated = simulated
        self.writing = writing
        let environment = ProcessInfo.processInfo.environment
        let home = environment["HOME"] ?? FileManager.default.homeDirectoryForCurrentUser.path
        let path = base ?? environment["RERACK_HOME"] ?? (home.isEmpty ? "" : home + "/Library/Application Support/Rerack")
        let directory = try Directory.base(path, create: writing)
        if simulated, let directory {
            root = try Directory(parent: directory.fd, name: "Demo", create: writing)
        } else {
            root = directory
        }
        if writing {
            guard let root, flock(root.fd, LOCK_EX | LOCK_NB) == 0 else {
                throw RerackError("Another Rerack command is running. Please try again.")
            }
        }
    }

    static func validName(_ name: String) -> Bool {
        name.utf8.count <= 64 && !name.hasSuffix(" ")
            && name.range(of: #"\A[a-zA-Z0-9][a-zA-Z0-9 _-]*\z"#, options: .regularExpression) != nil
    }

    private func folder(_ name: String, create: Bool = false) throws -> Directory? {
        guard let root else { return nil }
        return try Directory(parent: root.fd, name: name, create: create)
    }

    private func writable(_ folderName: String) throws -> Directory {
        guard writing, let directory = try folder(folderName, create: true) else {
            throw storageError("Cannot change a read-only store.")
        }
        return directory
    }

    private func layoutFile(_ name: String) throws -> String {
        guard Self.validName(name) else {
            throw RerackError("Use 1–64 letters, digits, spaces, - or _. Start with a letter or digit.")
        }
        return name + ".json"
    }

    func names() throws -> [String] { try folder("layouts")?.names() ?? [] }

    private func readLayout(in folderName: String, file: String) throws -> Layout? {
        guard let record = try folder(folderName)?.read(LayoutFile.self, file: file) else { return nil }
        guard record.version == 1, (try? record.layout.validate()) != nil else {
            throw storageError("Invalid or unsupported layout.")
        }
        return record.layout
    }

    func load(_ name: String) throws -> Layout {
        guard let layout = try readLayout(in: "layouts", file: layoutFile(name)) else {
            throw RerackError("No layout named '\(name)'. Refresh your layouts or save a new one.")
        }
        return layout
    }

    func save(_ layout: Layout, named name: String, overwrite: Bool) throws {
        let file = try layoutFile(name)
        try layout.validate()
        try writable("layouts").write(LayoutFile(version: 1, layout: layout), file: file, overwrite: overwrite)
    }

    func delete(_ name: String) throws {
        let file = try layoutFile(name)
        try writable("layouts").remove(file)
    }

    func loadJournal() throws -> Journal {
        guard let record = try folder("history")?.read(JournalFile.self, file: "undo.json") else {
            throw RerackError("There is no restore to undo.")
        }
        guard record.version == 1 else { throw storageError("Unsupported undo history.") }
        try validateJournal(record.journal)
        return record.journal
    }

    private func validateJournal(_ journal: Journal) throws {
        try journal.validate()
        guard simulated ? journal.keys.isEmpty : journal.keys.count == journal.before.windows.count else {
            throw storageError("Cannot verify the original windows for this undo.")
        }
    }

    func saveJournal(_ journal: Journal) throws {
        try validateJournal(journal)
        try writable("history").write(JournalFile(version: 1, journal: journal), file: "undo.json", overwrite: true)
    }

    func deleteJournal() throws { try writable("history").remove("undo.json") }

    func loadActive() throws -> Layout? {
        guard simulated else { throw RerackError("No simulated desktop in live mode.") }
        return try readLayout(in: "desktop", file: "active.json")
    }

    func saveActive(_ layout: Layout) throws {
        guard simulated else { throw RerackError("No simulated desktop in live mode.") }
        try layout.validate()
        try writable("desktop").write(LayoutFile(version: 1, layout: layout), file: "active.json", overwrite: true)
    }
}
