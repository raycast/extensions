import Foundation
import XCTest
@testable import RerackCore

final class WorkspaceTests: XCTestCase {
    private func withStore(_ body: (Store) throws -> Void) throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let store = try Store(simulated: true, writing: true, base: root.path)
        defer { try? FileManager.default.removeItem(at: root) }
        try body(store)
    }

    private func apply(_ layout: Layout?, in store: Store) throws -> CommandResult {
        try Workspace.restore(store: store, name: "test", layout: layout, preview: false, json: false)
    }

    func testReopeningInPlacePreservesLastUndo() throws {
        try withStore { store in
            let code = try XCTUnwrap(Demo.layout("code"))
            XCTAssertEqual(try apply(code, in: store).code, 0)
            let history = try encodeJSON(store.loadJournal())
            let saved = try XCTUnwrap(store.loadActive())
            var desktop = saved
            desktop.windows.removeAll { $0.bundle == "demo.Chrome" }
            try store.saveActive(desktop)
            let result = try apply(saved, in: store)
            XCTAssertTrue(result.output.contains("1 reopened, 0 moved"))
            XCTAssertEqual(try encodeJSON(store.loadJournal()), history)
            XCTAssertEqual(try apply(nil, in: store).code, 0)
            XCTAssertEqual(try store.loadActive()?.windows.count, 5)
        }
    }

    func testUndoOfUnchangedJournalEntryIsComplete() throws {
        try withStore { store in
            let current = Demo.live
            try store.saveJournal(Journal(before: current, after: current, keys: []))
            XCTAssertEqual(try apply(nil, in: store).code, 0)
            XCTAssertThrowsError(try store.loadJournal())
            XCTAssertNil(try store.loadActive())
        }
    }

    func testAppOnlyAndMinimizedRestore() throws {
        try withStore { store in
            var current = Demo.live
            current.windows[0].minimized = true
            current.windows.removeAll { $0.bundle == "demo.Slack" }
            try store.saveActive(current)
            let saved = Layout(screens: current.screens, windows: [current.windows[0]], apps: ["demo.Slack"])
            let preview = try Workspace.restore(store: store, name: "desk", layout: saved, preview: true, json: true)
            XCTAssertTrue(preview.output.contains("demo.Slack"))
            XCTAssertEqual(try store.loadActive()?.windows, current.windows)
            XCTAssertEqual(try apply(saved, in: store).code, 0)
            XCTAssertEqual(try store.loadActive()?.windows[0].minimized, false)
            XCTAssertEqual(try apply(nil, in: store).code, 0)
            XCTAssertEqual(try store.loadActive()?.windows[0].minimized, true)
            XCTAssertEqual(try store.loadActive()?.windows.count, 5)
        }
    }

    func testGeometryOnlyLayoutUsesTheActiveDesktop() throws {
        var slot = Demo.live.windows[0]
        slot.space = ""
        let old = Layout(screens: Demo.live.screens, windows: [slot], apps: [], workspace: false)
        try old.validate()
        XCTAssertEqual(try Inventory.simulated(Demo.live).resolve(old).windows.first?.space, "demo")
        let missing = Inventory(desktops: [], screens: old.screens)
        XCTAssertThrowsError(try missing.resolve(old))
    }
}
