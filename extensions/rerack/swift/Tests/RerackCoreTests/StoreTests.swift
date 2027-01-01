import Foundation
import XCTest
@testable import RerackCore

final class StoreTests: XCTestCase {
    private func scratchRoot() throws -> URL {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: false,
                                                attributes: [.posixPermissions: 0o700])
        addTeardownBlock { try FileManager.default.removeItem(at: root) }
        return root
    }

    private var layout: Layout {
        let frame = CGRect(x: -999.5, y: 30, width: 999.5, height: 700)
        let slot = Slot(bundle: "com.example.browser", space: "desktop-3", display: "A",
                        frame: frame, minimized: true)
        return Layout(screens: [Screen(id: "A", area: frame)], windows: [slot], apps: [])
    }

    func testNamesCannotEscapeStore() {
        for name in ["default", "A", "Work 2", "Large_layout-v1", "undo", String(repeating: "a", count: 64)] {
            XCTAssertTrue(Store.validName(name))
        }
        for name in ["", ".", "..", ".hidden", "../escape", "/absolute", "sub/file", "a\\b",
                     " lead", "end ", "name\n", "--options", "café", "a.b", "a\tb", String(repeating: "a", count: 65)] {
            XCTAssertFalse(Store.validName(name))
        }
        for path in ["", "/", "relative", "/tmp/../escape", "/tmp/a\0b"] {
            XCTAssertThrowsError(try Store(simulated: false, writing: false, base: path))
        }
    }

    func testReadOnlyDoesNotCreateFoldersAndWriterExcludesASecondWriter() throws {
        let root = try scratchRoot().appendingPathComponent("data")
        let reader = try Store(simulated: true, writing: false, base: root.path)
        XCTAssertEqual(try reader.names(), [])
        XCTAssertNil(try reader.loadActive())
        XCTAssertThrowsError(try reader.save(layout, named: "test", overwrite: false))
        XCTAssertFalse(FileManager.default.fileExists(atPath: root.path))

        let writer = try Store(simulated: true, writing: true, base: root.path)
        XCTAssertThrowsError(try Store(simulated: true, writing: true, base: root.path))
        try writer.save(layout, named: "Example", overwrite: false)
        try writer.saveActive(layout)
        XCTAssertEqual(try writer.loadActive()?.windows, layout.windows)
        let live = try Store(simulated: false, writing: false, base: root.path)
        XCTAssertEqual(try live.names(), [])
        XCTAssertThrowsError(try live.loadActive())
        for component in ["", "Demo", "Demo/layouts", "Demo/layouts/Example.json"] {
            let path = root.appendingPathComponent(component).path
            let attributes = try FileManager.default.attributesOfItem(atPath: path)
            XCTAssertEqual(attributes[.posixPermissions] as? Int, component.hasSuffix(".json") ? 0o600 : 0o700)
        }
    }

    func testOwnerOnlyFilesAndDirectoriesRejectLinks() throws {
        let root = try scratchRoot()
        let store = try Store(simulated: false, writing: true, base: root.path)
        try store.save(layout, named: "real", overwrite: false)
        let directory = root.appendingPathComponent("layouts")
        let file = directory.appendingPathComponent("real.json")
        let manager = FileManager.default
        try manager.createSymbolicLink(at: directory.appendingPathComponent("link.json"), withDestinationURL: file)
        XCTAssertThrowsError(try store.load("link"))
        XCTAssertThrowsError(try store.save(layout, named: "link", overwrite: true))
        XCTAssertThrowsError(try store.delete("link"))
        XCTAssertEqual(try store.names(), ["real"])
        let alias = directory.appendingPathComponent("hard.json")
        try manager.linkItem(at: file, to: alias)
        XCTAssertThrowsError(try store.load("real"))
        XCTAssertThrowsError(try store.delete("hard"))
        try manager.removeItem(at: alias)
        try manager.setAttributes([.posixPermissions: 0o644], ofItemAtPath: file.path)
        XCTAssertThrowsError(try store.load("real"))
        try manager.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
        try manager.setAttributes([.posixPermissions: 0o755], ofItemAtPath: directory.path)
        XCTAssertThrowsError(try store.names())
        XCTAssertThrowsError(try store.load("real"))
        try manager.setAttributes([.posixPermissions: 0o700], ofItemAtPath: directory.path)
        XCTAssertEqual(try store.load("real").windows, layout.windows)
        let linked = root.appendingPathComponent("Demo")
        try manager.createSymbolicLink(at: linked, withDestinationURL: directory)
        XCTAssertThrowsError(try Store(simulated: true, writing: false, base: root.path))
    }

    func testGeometryOnlyLayoutDefaultsAndDropsExtraMetadataOnCopy() throws {
        let root = try scratchRoot()
        let store = try Store(simulated: false, writing: true, base: root.path)
        try store.save(layout, named: "original", overwrite: false)
        let file = root.appendingPathComponent("layouts/original.json")
        let fixture = Data("""
        {"version":1,"layout":{
          "displays":[{"id":"A","area":{"x":-999.5,"y":30,"w":999.5,"h":700}}],
          "windows":[{"bundle":"com.google.Chrome","display":"A","tabs":["discard"],
                      "rect":{"x":-999.5,"y":30,"w":999.5,"h":700}}],
          "encrypted_tabs":{"extra":true}
        }}
        """.utf8)
        try fixture.write(to: file)
        let read = try store.load("original")
        XCTAssertFalse(read.workspace)
        XCTAssertEqual(read.windows.first?.space, "")
        XCTAssertEqual(read.windows.first?.minimized, false)
        XCTAssertEqual(read.windows.first?.frame, layout.windows.first?.frame)
        try store.save(read, named: "copy", overwrite: false)
        XCTAssertEqual(try Data(contentsOf: file), fixture)
        let copied = try String(contentsOf: root.appendingPathComponent("layouts/copy.json"), encoding: .utf8)
        XCTAssertFalse(copied.contains("tabs"))
        XCTAssertFalse(copied.contains("discard"))
        XCTAssertEqual(try store.names(), ["copy", "original"])
        try store.delete("copy")
        XCTAssertEqual(try store.names(), ["original"])
    }

    func testInvalidWritesPreserveSnapshotAndInvalidFilesFailClosed() throws {
        let root = try scratchRoot()
        let store = try Store(simulated: false, writing: true, base: root.path)
        try store.save(layout, named: "work", overwrite: false)
        var invalid = layout
        invalid.windows[0].display = "missing"
        XCTAssertThrowsError(try store.save(invalid, named: "work", overwrite: true))
        XCTAssertThrowsError(try store.save(layout, named: "work", overwrite: false))
        XCTAssertThrowsError(try store.save(layout, named: "../work", overwrite: true))
        XCTAssertEqual(try store.load("work").windows, layout.windows)
        let file = root.appendingPathComponent("layouts/work.json")
        let encoded = try JSONEncoder().encode(layout)
        let future = Data("{\"version\":2,\"layout\":".utf8) + encoded + Data("}".utf8)
        for data in [Data(), Data("{".utf8), future, Data(repeating: 32, count: 4 * 1024 * 1024 + 1)] {
            try data.write(to: file)
            XCTAssertThrowsError(try store.load("work"))
        }
    }

    func testJournalRoundTripAndInvalidReplacement() throws {
        let root = try scratchRoot()
        let store = try Store(simulated: false, writing: true, base: root.path)
        XCTAssertThrowsError(try store.loadJournal())
        var after = layout
        after.windows[0].minimized = false
        let key = WindowKey(pid: 12, number: 31)
        try store.saveJournal(Journal(before: layout, after: after, keys: [key]))
        XCTAssertThrowsError(try store.saveJournal(Journal(before: layout, after: after, keys: [])))
        let journal = try store.loadJournal()
        XCTAssertEqual(journal.before.windows, layout.windows)
        XCTAssertEqual(journal.after.windows, after.windows)
        XCTAssertEqual(journal.keys.first?.number, key.number)
        try store.deleteJournal()
        XCTAssertThrowsError(try store.loadJournal())
    }
}
