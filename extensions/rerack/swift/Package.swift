// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "RerackSwift",
    platforms: [.macOS(.v15)],
    dependencies: [
        .package(url: "https://github.com/raycast/extensions-swift-tools", from: "1.1.0")
    ],
    targets: [
        .target(name: "RerackCore"),
        .executableTarget(
            name: "RerackSwift",
            dependencies: [
                "RerackCore",
                .product(name: "RaycastSwiftMacros", package: "extensions-swift-tools"),
                .product(name: "RaycastSwiftPlugin", package: "extensions-swift-tools"),
                .product(name: "RaycastTypeScriptPlugin", package: "extensions-swift-tools")
            ]
        ),
        .testTarget(name: "RerackCoreTests", dependencies: ["RerackCore"])
    ]
)
