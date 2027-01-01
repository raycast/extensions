import XCTest
@testable import RerackCore

final class PlannerTests: XCTestCase {
    private let screen = Screen(id: "external", area: CGRect(x: 0, y: 0, width: 1200, height: 800))

    private func chrome(x: CGFloat = 0, space: String = "work", minimized: Bool = false) -> Slot {
        Slot(bundle: "com.google.Chrome", space: space, display: screen.id,
             frame: CGRect(x: x, y: 0, width: 600, height: 800), minimized: minimized)
    }

    func testMissingBrowserDoesNotStealRightWindowOrWindowOnAnotherDesktop() throws {
        let layout = Layout(screens: [screen], windows: [chrome(), chrome(x: 600)], apps: [])
        let plan = try Planner.plan(layout, screens: [screen], live: [chrome(space: "home"), chrome(x: 600)])
        XCTAssertNil(plan[0].match)
        XCTAssertEqual(plan[1].match, 1)
        XCTAssertTrue(plan[1].inPlace)
    }

    func testMinimizedWindowNeedsWakingEvenAtSavedPosition() throws {
        let layout = Layout(screens: [screen], windows: [chrome(minimized: true)], apps: [])
        let plan = try Planner.plan(layout, screens: [screen], live: [chrome(minimized: true)])
        XCTAssertEqual(plan[0].match, 0)
        XCTAssertFalse(plan[0].inPlace)
        XCTAssertTrue(try Planner.plan(layout, screens: [screen], live: [chrome()])[0].inPlace)
    }

    func testReconnectedDisplayKeepsSharedEdgeAfterScaling() throws {
        let layout = Layout(screens: [screen], windows: [chrome(), chrome(x: 600)], apps: [])
        let moved = Screen(id: screen.id, area: CGRect(x: -999, y: 42, width: 999, height: 700))
        let plan = try Planner.plan(layout, screens: [moved], live: [])
        XCTAssertEqual(plan[0].target.frame.maxX, plan[1].target.frame.minX)
        XCTAssertEqual(plan[0].target.frame.union(plan[1].target.frame), moved.area)
        XCTAssertThrowsError(try Planner.plan(layout, screens: [], live: []))
    }

    func testUnknownAndSharedWindowIDsHaveNoUniqueDesktop() {
        let desktops = [
            Desktop(key: "a", display: "Main", index: 0, total: 2, active: true, normal: [1], all: [1]),
            Desktop(key: "b", display: "Main", index: 1, total: 2, active: false, normal: [], all: [1, 2])
        ]
        XCTAssertNil(Inventory.uniqueSpace(1, in: desktops))
        XCTAssertNil(Inventory.uniqueSpace(3, in: desktops))
        XCTAssertEqual(Inventory.uniqueSpace(2, in: desktops)?.key, "b")
    }

    func testHelperSurfacesDoNotMaskAClosedWindowOrBecomeBrowserSlots() {
        let desktops = [
            Desktop(key: "a", display: "Main", index: 0, total: 2, active: true,
                    normal: [3], all: [1, 2, 3]),
            Desktop(key: "b", display: "Main", index: 1, total: 2, active: false,
                    normal: [4], all: [1, 4])
        ]
        func classify(_ id: UInt32) -> Inventory.Surface {
            Inventory.classify(id, desktops: desktops, standard: false, minimized: false, hidden: false)
        }
        guard case .helper = classify(1), case .helper = classify(5),
              case .lastFrame(let closed) = classify(2), case .ambiguous = classify(3),
              case .window(let inactive) = classify(4) else {
            return XCTFail("Unexpected classification for auxiliary or inactive windows")
        }
        XCTAssertEqual(closed.key, "a")
        XCTAssertEqual(inactive.key, "b")
    }

    func testRestoredSnapshotProducesNoFurtherWork() throws {
        let layout = Layout(screens: [screen], windows: [chrome(), chrome(x: 600), chrome(space: "home")], apps: [])
        let live = Array(layout.windows.reversed())
        let plan = try Planner.plan(layout, screens: [screen], live: live)
        XCTAssertEqual(Set(plan.compactMap(\.match)).count, 3)
        XCTAssertTrue(plan.allSatisfy(\.inPlace))
    }

    func testOffscreenWindowIsMatchedInsteadOfReopened() throws {
        let layout = Layout(screens: [screen], windows: [chrome(), chrome(x: 600)], apps: [])
        let frame = chrome(x: -3000).frame
        let display = Inventory.displayID(for: frame, on: [screen])
        XCTAssertNil(display)
        let stranded = Slot(bundle: chrome().bundle, space: "work", display: display ?? "",
                            frame: frame, minimized: false)
        let plan = try Planner.plan(layout, screens: [screen], live: [chrome(x: 600), stranded])
        XCTAssertEqual(plan[0].match, 1)
        XCTAssertFalse(plan[0].inPlace)
        XCTAssertTrue(plan[1].inPlace)
        XCTAssertThrowsError(try Layout(screens: [screen], windows: [stranded], apps: []).validate())
    }

    func testValidationRejectsInvalidOrConflictingTargets() {
        for app in ["com.apple.exposelauncher", "../other.app", "com.raycast.macos", chrome().bundle] {
            XCTAssertThrowsError(try Layout(screens: [screen], windows: [chrome()], apps: [app]).validate())
        }
        for slot in [chrome(space: ""), chrome(x: 4000), chrome(x: .infinity)] {
            XCTAssertThrowsError(try Layout(screens: [screen], windows: [slot], apps: []).validate())
        }
        XCTAssertNoThrow(try Layout(screens: [screen], windows: [], apps: ["com.tinyspeck.slackmacgap"]).validate())
    }
}
