import XCTest
@testable import RerackCore

final class CommandTests: XCTestCase {
    func testDefaultAndNamedRestores() throws {
        for args in [[], ["restore"]] {
            let options = try Arguments(args)
            XCTAssertEqual(options.action, .restore)
            XCTAssertEqual(options.name, "default")
        }
        let named = try Arguments(["3", "--dry-run", "--json"])
        XCTAssertTrue(named.preview && named.json)
        XCTAssertEqual(named.name, "3")
        let reserved = try Arguments(["restore", "--", "undo"])
        XCTAssertEqual(reserved.action, .restore)
        XCTAssertEqual(reserved.name, "undo")
    }

    func testAppFiltersAndMissionControl() throws {
        let options = try Arguments(["save", "--app", "demo.Editor", "--app", "demo.Agent",
                                     "--app", "demo.Editor", "--", "Dev team"])
        XCTAssertEqual(options.name, "Dev team")
        XCTAssertEqual(options.apps, ["demo.Editor", "demo.Agent"])
        XCTAssertEqual(try Arguments(["allow", "--", Spaces.missionHost]).name, Spaces.missionHost)
        XCTAssertThrowsError(try Arguments(["save", "--app", Spaces.missionHost]))
        XCTAssertThrowsError(try Arguments(["allow", "--", "--help"]))
    }

    func testUnsafeArgumentsFailBeforeAnyDesktopOperation() {
        for args in [["save", "--", "--force"], ["save", "--app", "bad/arg"], ["restore", "--", "--help"],
                     ["delete"], ["save", "../escape"], ["delete", "--force", "daily"], ["undo", "name"],
                     ["save", "--tabs", "work"], ["restore", "work", "--tabs"], ["restore", "work", "extra"]] {
            XCTAssertThrowsError(try Arguments(args), args.joined(separator: " "))
        }
    }

    func testJSONIsReadOnlyAndDetailsRequireAJSONList() throws {
        for args in [["list", "--details", "--json"], ["apps", "--json"], ["show", "--json"],
                     ["restore", "--dry-run", "--json"], ["undo", "--dry-run", "--json"]] {
            XCTAssertTrue(try Arguments(args).json)
        }
        for args in [["apps", "--details", "--json"], ["list", "--details"], ["save", "--dry-run"],
                     ["restore", "--json"], ["undo", "--json"], ["allow", "demo.Terminal", "--json"]] {
            XCTAssertThrowsError(try Arguments(args), args.joined(separator: " "))
        }
    }

    func testDemoPreviewsBothLayoutsWithoutWindowAccess() {
        let demo = Rerack.run(["demo"])
        XCTAssertEqual(demo.code, 0)
        XCTAssertTrue(demo.output.contains("rerack code"))
        XCTAssertTrue(demo.output.contains("rerack review"))
        XCTAssertTrue(demo.output.contains("demo.Chrome"))
    }
}
