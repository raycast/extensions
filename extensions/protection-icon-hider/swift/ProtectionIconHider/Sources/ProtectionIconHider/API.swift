import AppKit
import ApplicationServices
import RaycastSwiftMacros

/// What the extension needs to know about the hider.
struct HiderInfo: Encodable {
    /// Whether the background hider is running.
    let running: Bool
    let pid: Int32?
    /// `needsAccess`, `waiting`, `hiding` or `island`, as last reported by the hider.
    let status: String?
    /// Milliseconds since 1970 when the hider last reported.
    let updatedAt: Double?
    let startedAt: Double?
    /// Whether Raycast, which the hider runs as part of, has Accessibility access.
    let trusted: Bool
    let macOSVersion: String
    /// macOS 27.3 and later show the System & App Protection Override icon.
    let showsProtectionIcon: Bool

    init(files: HiderFiles) {
        let pid = HiderProcess.runningPID(files: files)
        let file = pid == nil ? nil : HiderProcess.readStatus(files: files)
        running = pid != nil
        self.pid = pid.flatMap { $0 > 0 ? $0 : nil }
        // Until the hider has looked at the menu bar, its status is only the starting value.
        status = file?.settled == false ? nil : file?.status.rawValue
        updatedAt = file?.updatedAt
        startedAt = file?.startedAt
        trusted = AXIsProcessTrusted()
        let version = ProcessInfo.processInfo.operatingSystemVersion
        macOSVersion = "\(version.majorVersion).\(version.minorVersion)" + (version.patchVersion > 0 ? ".\(version.patchVersion)" : "")
        showsProtectionIcon = (version.majorVersion, version.minorVersion) >= (27, 3)
    }
}

/// Starts the background hider if it isn't running yet.
@raycast func startHider(supportPath: String) throws -> HiderInfo {
    let files = HiderFiles(supportPath: supportPath)
    try HiderProcess.start(files: files)
    return HiderInfo(files: files)
}

/// Stops the background hider. The icon shows again right away.
@raycast func stopHider(supportPath: String) throws -> HiderInfo {
    let files = HiderFiles(supportPath: supportPath)
    try HiderProcess.stop(files: files)
    return HiderInfo(files: files)
}

/// Stops the background hider, then starts it again.
@raycast func restartHider(supportPath: String) throws -> HiderInfo {
    let files = HiderFiles(supportPath: supportPath)
    try HiderProcess.stop(files: files)
    try HiderProcess.start(files: files)
    return HiderInfo(files: files)
}

@raycast func getHiderInfo(supportPath: String) -> HiderInfo {
    HiderInfo(files: HiderFiles(supportPath: supportPath))
}

/// Shows macOS's own request for Accessibility access, which is granted to Raycast. Returns whether access is already granted.
@raycast func requestAccessibilityAccess() -> Bool {
    AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary)
}

/// Where macOS puts the icon on this Mac, for troubleshooting. Nothing that belongs to another app is included.
@raycast func getDiagnostics() -> String {
    var model = [CChar](repeating: 0, count: 64), size = model.count
    sysctlbyname("hw.model", &model, &size, nil, 0)
    let header = "macOS \(ProcessInfo.processInfo.operatingSystemVersionString), \(String(cString: model)), Accessibility \(AXIsProcessTrusted() ? "granted" : "not granted")\n"
    guard AXIsProcessTrusted() else { return header }
    return header + IconFinder.diagnostics()
}

/// The background hider itself. Started by `startHider`; it runs until stopped and never returns.
@raycast func runHider(directory: String) {
    MainActor.assumeIsolated { () -> Void in
        HiderDaemon.run(files: HiderFiles(directory: directory))
    }
}
