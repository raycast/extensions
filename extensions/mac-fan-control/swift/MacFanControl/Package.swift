// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "MacFanControl",
    platforms: [.macOS(.v13)],
    dependencies: [
        .package(url: "https://github.com/raycast/extensions-swift-tools", from: "1.0.4"),
        .package(url: "https://github.com/triuzzi/macos-fan-control", from: "2.0.1"),
    ],
    targets: [
        .executableTarget(
            name: "MacFanControl",
            dependencies: [
                .product(name: "FanControlCore", package: "macos-fan-control"),
                .product(name: "RaycastSwiftMacros", package: "extensions-swift-tools"),
                .product(name: "RaycastSwiftPlugin", package: "extensions-swift-tools"),
                .product(name: "RaycastTypeScriptPlugin", package: "extensions-swift-tools"),
            ]
        ),
    ]
)
