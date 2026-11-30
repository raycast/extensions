// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "MacFanControl",
    platforms: [.macOS(.v13)],
    dependencies: [
        .package(url: "https://github.com/raycast/extensions-swift-tools", from: "1.0.4"),
    ],
    targets: [
        // The core from triuzzi/macos-fan-control v1.2.4, vendored unmodified: the
        // entry point is renamed with a define, so this file matches the tag.
        .target(
            name: "CFanControl",
            cSettings: [.define("main", to: "fan_control_main")],
            linkerSettings: [.linkedFramework("IOKit"), .linkedFramework("CoreFoundation")]
        ),
        .executableTarget(
            name: "MacFanControl",
            dependencies: [
                "CFanControl",
                .product(name: "RaycastSwiftMacros", package: "extensions-swift-tools"),
                .product(name: "RaycastSwiftPlugin", package: "extensions-swift-tools"),
                .product(name: "RaycastTypeScriptPlugin", package: "extensions-swift-tools"),
            ]
        ),
    ]
)
