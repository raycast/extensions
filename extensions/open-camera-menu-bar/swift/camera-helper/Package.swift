// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "OpenCameraHelper",
    platforms: [.macOS(.v12)],
    targets: [
        .executableTarget(
            name: "OpenCameraHelper",
            path: "Sources",
            linkerSettings: [
                // Embed Info.plist so macOS has a camera usage description
                // if it ever treats the helper as its own responsible process.
                .unsafeFlags([
                    "-Xlinker", "-sectcreate",
                    "-Xlinker", "__TEXT",
                    "-Xlinker", "__info_plist",
                    "-Xlinker", "Info.plist",
                ]),
            ]
        ),
    ]
)
