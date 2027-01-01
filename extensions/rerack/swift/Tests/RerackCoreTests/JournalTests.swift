import XCTest
@testable import RerackCore

final class JournalTests: XCTestCase {
    private let screen = Screen(id: "main", area: CGRect(x: 0, y: 0, width: 1400, height: 900))

    private func slot(_ x: CGFloat, minimized: Bool = false) -> Slot {
        Slot(bundle: "demo.Editor", space: "work", display: screen.id,
             frame: CGRect(x: x, y: 0, width: 600, height: 800), minimized: minimized)
    }

    private var journal: Journal {
        Journal(
            before: Layout(screens: [screen], windows: [slot(50), slot(700, minimized: true)], apps: []),
            after: Layout(screens: [screen], windows: [slot(0), slot(700)], apps: []),
            keys: [WindowKey(pid: 10, number: 1), WindowKey(pid: 10, number: 2)]
        )
    }

    private func inventory(_ windows: [Observed]) -> Inventory {
        Inventory(desktops: [], screens: [screen], windows: windows)
    }

    func testReusedWindowNumberAndReplacementWindowAreSkipped() throws {
        let current = inventory([
            Observed(pid: 11, number: 1, slot: slot(0)),
            Observed(pid: 10, number: 3, slot: slot(700))
        ])
        let plan = try journal.plan(in: current, simulated: false)
        XCTAssertTrue(plan.compactMap(\.match).isEmpty)
    }

    func testUserChangesToFrameOrMinimizedStateAreLeftAlone() throws {
        let current = inventory([
            Observed(pid: 10, number: 1, slot: slot(40)),
            Observed(pid: 10, number: 2, slot: slot(700, minimized: true))
        ])
        let plan = try journal.plan(in: current, simulated: false)
        XCTAssertTrue(plan.compactMap(\.match).isEmpty)
    }

    func testUndoRestoresMinimizationEvenWhenFrameIsUnchanged() throws {
        let current = inventory([Observed(pid: 10, number: 2, slot: slot(700))])
        let plan = try journal.plan(in: current, simulated: false)
        XCTAssertNil(plan[0].match)
        XCTAssertEqual(plan[1].match, 0)
        XCTAssertFalse(plan[1].inPlace)
        XCTAssertTrue(plan[1].target.minimized)
    }

    func testDisplayChangeRequiresReconnectingTheOriginalArrangement() {
        let moved = Screen(id: screen.id, area: screen.area.offsetBy(dx: 120, dy: 0))
        let replacement = Screen(id: "other", area: screen.area)
        let arrangements: [[Screen]] = [[], [moved], [replacement]]
        for displays in arrangements {
            let current = Inventory(desktops: [], screens: displays)
            XCTAssertThrowsError(try journal.plan(in: current, simulated: false))
        }
    }

    func testPartialUndoRetainsOnlyTheMatchingBeforeAfterAndKeyForRetry() throws {
        let saved = journal
        let pending = try XCTUnwrap(saved.remaining(excluding: [0]))
        XCTAssertEqual(pending.before.windows, [saved.before.windows[1]])
        XCTAssertEqual(pending.after.windows, [saved.after.windows[1]])
        XCTAssertEqual(pending.keys, [saved.keys[1]])
        let current = inventory([
            Observed(pid: 10, number: 1, slot: slot(50)),
            Observed(pid: 10, number: 2, slot: slot(700))
        ])
        XCTAssertEqual(try pending.plan(in: current, simulated: false).compactMap(\.match), [1])
        XCTAssertNil(pending.remaining(excluding: [0]))
    }

    func testMissingKeysOnlyAllowUnambiguousSimulationMatches() throws {
        var synthetic = journal
        synthetic.keys = []
        let current = inventory([
            Observed(pid: 0, number: 0, slot: slot(0)),
            Observed(pid: 0, number: 0, slot: slot(0)),
            Observed(pid: 0, number: 0, slot: slot(700))
        ])
        XCTAssertThrowsError(try synthetic.plan(in: current, simulated: false))
        let plan = try synthetic.plan(in: current, simulated: true)
        XCTAssertNil(plan[0].match)
        XCTAssertEqual(plan[1].match, 2)
    }
}
