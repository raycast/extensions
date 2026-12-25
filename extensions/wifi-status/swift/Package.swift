// swift-tools-version: 6.0

import PackageDescription

// Built by Raycast's Swift bridge (`import "swift:../swift"`) into assets/compiled_raycast_swift/swift.
let package = Package(
  name: "WiFiStatus",
  platforms: [.macOS(.v14)],
  dependencies: [
    .package(url: "https://github.com/raycast/extensions-swift-tools", from: "1.1.0")
  ],
  targets: [
    .executableTarget(
      name: "WiFiStatus",
      dependencies: [
        .product(name: "RaycastSwiftMacros", package: "extensions-swift-tools"),
        .product(name: "RaycastSwiftPlugin", package: "extensions-swift-tools"),
        .product(name: "RaycastTypeScriptPlugin", package: "extensions-swift-tools"),
      ],
      path: "Sources"
    )
  ]
)
