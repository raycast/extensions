// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "MagnifierHelper",
    platforms: [
        .macOS(.v13)
    ],
    dependencies: [
        .package(url: "https://github.com/raycast/extensions-swift-tools", from: "1.1.0")
    ],
    targets: [
        .executableTarget(
            name: "MagnifierHelper",
            dependencies: [
                .product(name: "RaycastSwiftMacros", package: "extensions-swift-tools"),
                .product(name: "RaycastSwiftPlugin", package: "extensions-swift-tools"),
                .product(name: "RaycastTypeScriptPlugin", package: "extensions-swift-tools"),
            ]
        )
    ]
)
