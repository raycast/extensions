// swift-tools-version: 6.0
import Foundation
import PackageDescription

let infoPlist = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
    .appendingPathComponent("Info.plist").path

let package = Package(
    name: "LidLightHelper",
    platforms: [.macOS(.v14)],
    dependencies: [
        .package(url: "https://github.com/raycast/extensions-swift-tools", exact: "1.1.0")
    ],
    targets: [
        .target(name: "LogoLightCore", linkerSettings: [.linkedFramework("IOKit")]),
        .executableTarget(
            name: "LidLightHelper",
            dependencies: [
                "LogoLightCore",
                .product(name: "RaycastSwiftMacros", package: "extensions-swift-tools"),
                .product(name: "RaycastSwiftPlugin", package: "extensions-swift-tools"),
                .product(name: "RaycastTypeScriptPlugin", package: "extensions-swift-tools")
            ],
            linkerSettings: [
                // Supply macOS with the audio-capture explanation for the native executable.
                .unsafeFlags(["-Xlinker", "-sectcreate", "-Xlinker", "__TEXT",
                              "-Xlinker", "__info_plist", "-Xlinker", infoPlist])
            ]
        )
    ]
)
