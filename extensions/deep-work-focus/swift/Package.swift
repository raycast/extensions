// swift-tools-version: 5.9
import Foundation
import PackageDescription

let infoPlist = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("Resources/Info.plist").path
let cltFrameworksPath = "/Library/Developer/CommandLineTools/Library/Developer/Frameworks"
let cltUsrLibPath = "/Library/Developer/CommandLineTools/Library/Developer/usr/lib"
let developerDir = ProcessInfo.processInfo.environment["DEVELOPER_DIR"] ?? "/Library/Developer/CommandLineTools"
let hasCLTTesting = developerDir.hasPrefix("/Library/Developer/CommandLineTools")
    && FileManager.default.fileExists(atPath: "\(cltFrameworksPath)/Testing.framework")

let testSwiftSettings: [SwiftSetting] = hasCLTTesting
    ? [.unsafeFlags(["-F", cltFrameworksPath])]
    : []
// The CLT Testing.framework itself targets macOS 14. Only the test bundle
// links it. Keep the daemon and FocusCore deployable on macOS 13.
#if arch(arm64)
let testingTriple = "arm64-apple-macosx14.0"
#else
let testingTriple = "x86_64-apple-macosx14.0"
#endif
let testLinkerSettings: [LinkerSetting] = hasCLTTesting
    ? [.unsafeFlags(["-F", cltFrameworksPath, "-target", testingTriple, "-Xlinker", "-rpath", "-Xlinker", cltFrameworksPath, "-Xlinker", "-rpath", "-Xlinker", cltUsrLibPath])]
    : []

let package = Package(
    name: "DeepWorkFocusDaemon",
    platforms: [.macOS(.v13)],
    dependencies: [
        .package(url: "https://github.com/raycast/extensions-swift-tools", from: "1.1.0"),
    ],
    targets: [
        .target(
            name: "FocusCore",
            path: "Sources/FocusCore"
        ),
        .executableTarget(
            name: "DeepWorkFocusDaemon",
            dependencies: [
                "FocusCore",
                .product(name: "RaycastSwiftMacros", package: "extensions-swift-tools"),
                .product(name: "RaycastSwiftPlugin", package: "extensions-swift-tools"),
                .product(name: "RaycastTypeScriptPlugin", package: "extensions-swift-tools"),
            ],
            path: "Sources/DeepWorkFocusDaemon",
            linkerSettings: [
                .unsafeFlags(["-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", infoPlist]),
                .linkedFramework("AppKit"),
                .linkedFramework("ApplicationServices"),
                .linkedFramework("ImageIO"),
                .linkedFramework("Carbon"),
            ]
        ),
        .testTarget(
            name: "FocusCoreTests",
            dependencies: ["FocusCore"],
            path: "Tests/FocusCoreTests",
            swiftSettings: testSwiftSettings,
            linkerSettings: testLinkerSettings
        ),
    ]
)
