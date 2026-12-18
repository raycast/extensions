// swift-tools-version: 6.0

import PackageDescription

let package = Package(
  name: "MIDIMacros",
  platforms: [
    .macOS(.v13)
  ],
  products: [
    // Exposed only so the Swift tests in ../test/swift-tests can depend on it.
    .library(name: "MIDIBridge", targets: ["MIDIBridge"])
  ],
  dependencies: [
    .package(url: "https://github.com/raycast/extensions-swift-tools", from: "1.1.0")
  ],
  targets: [
    // Thin entry point: only the functions exported to TypeScript. Raycast's
    // tools allow a single executable target and generate its `main`.
    .executableTarget(
      name: "MIDIMacros",
      dependencies: [
        "MIDIBridge",
        .product(name: "RaycastSwiftMacros", package: "extensions-swift-tools"),
        .product(name: "RaycastSwiftPlugin", package: "extensions-swift-tools"),
        .product(name: "RaycastTypeScriptPlugin", package: "extensions-swift-tools"),
      ]
    ),
    // CoreMIDI code, free of Raycast imports so it can be tested directly.
    // Its tests live in ../test/swift-tests so they stay out of the Store submission.
    .target(name: "MIDIBridge"),
  ]
)
