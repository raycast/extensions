// swift-tools-version: 6.0
import PackageDescription

let package = Package(
  name: "LastLook",
  platforms: [.macOS(.v13)],
  products: [
    .library(name: "LastLookCore", targets: ["LastLookCore"])
  ],
  dependencies: [
    .package(url: "https://github.com/raycast/extensions-swift-tools", from: "1.1.0")
  ],
  targets: [
    .target(name: "LastLookCore"),
    .executableTarget(
      name: "LastLook",
      dependencies: [
        "LastLookCore",
        .product(name: "RaycastSwiftMacros", package: "extensions-swift-tools"),
        .product(name: "RaycastSwiftPlugin", package: "extensions-swift-tools"),
        .product(name: "RaycastTypeScriptPlugin", package: "extensions-swift-tools"),
      ]
    ),
    .testTarget(name: "LastLookCoreTests", dependencies: ["LastLookCore"]),
  ]
)
