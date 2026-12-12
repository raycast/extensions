// swift-tools-version: 6.0

import PackageDescription

// Raycast's Swift build plugin selects the package scheme and copies its one
// executable into the extension. No remote packages or prebuilt code are needed.
let package = Package(
  name: "BellhopPanel",
  platforms: [.macOS(.v13)],
  targets: [
    .executableTarget(name: "BellhopPanel"),
    .testTarget(name: "BellhopPanelTests", dependencies: ["BellhopPanel"]),
  ]
)
