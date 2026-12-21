import Foundation

public enum RuleDecision: Equatable, Sendable {
    case allowed
    case blocked
}

public struct NormalizedSitePattern: Equatable, Hashable, Sendable {
    public let host: String
    public let path: String

    public var canonical: String {
        path.isEmpty ? host : "\(host)\(path)"
    }
}

public enum FocusRulesEngine {
    public static let daemonBundleId = "com.aesadde.deep-work-focus"

    public static let exemptBundleIds: Set<String> = [
        "com.apple.finder",
        "com.raycast.macos",
        "com.apple.systempreferences",
        daemonBundleId,
        "com.apple.loginwindow",
        "com.apple.SecurityAgent",
        "com.apple.CoreServicesUIAgent",
        "com.apple.ScreenSaver.Engine",
        "com.apple.UserNotificationCenter",
        "com.apple.LocalAuthentication.UIAgent",
        "com.apple.authorizationhost",
    ]

    public static let supportedBrowsers: [String: String] = [
        "com.apple.Safari": "Safari",
        "com.google.Chrome": "Google Chrome",
        "company.thebrowser.Browser": "Arc",
        "com.brave.Browser": "Brave Browser",
        "com.microsoft.edgemac": "Microsoft Edge",
        "com.vivaldi.Vivaldi": "Vivaldi",
        "com.kagi.kagimacOS": "Orion",
        "net.imput.helium": "Helium",
        "org.chromium.Chromium": "Chromium",
        "com.google.Chrome.canary": "Google Chrome Canary",
        "com.google.chrome.for.testing": "Google Chrome for Testing",
        "com.brave.Browser.beta": "Brave Browser Beta",
        "com.brave.Browser.nightly": "Brave Browser Nightly",
        "com.microsoft.edgemac.Beta": "Microsoft Edge Beta",
        "com.microsoft.edgemac.Dev": "Microsoft Edge Dev",
        // Firefox-family browsers expose no AppleScript tab URL; read via Accessibility instead.
        "app.zen-browser.zen": "Zen",
        "org.mozilla.firefox": "Firefox",
        "org.mozilla.firefoxdeveloperedition": "Firefox Developer Edition",
        "org.mozilla.nightly": "Firefox Nightly",
    ]

    /// Browsers without a usable scripting dictionary (Accessibility only).
    public static let accessibilityOnlyBrowsers: Set<String> = [
        "app.zen-browser.zen",
        "org.mozilla.firefox",
        "org.mozilla.firefoxdeveloperedition",
        "org.mozilla.nightly",
    ]

    /// Chromium installed web apps (e.g. X.app installed from Helium) have bundle IDs
    /// of the form BROWSER_ID + ".app." + EXTENSION_ID. Returns the owning browser bundle ID.
    public static func webAppHostBrowser(bundleId: String?) -> String? {
        guard let bundleId, let range = bundleId.range(of: ".app.") else { return nil }
        let host = String(bundleId[..<range.lowerBound])
        return supportedBrowsers[host] != nil ? host : nil
    }

    public static func isSupportedBrowser(bundleId: String?) -> Bool {
        guard let bundleId else { return false }
        if supportedBrowsers[bundleId] != nil { return true }
        return webAppHostBrowser(bundleId: bundleId) != nil
    }

    public static func browserDisplayName(bundleId: String) -> String {
        if let name = supportedBrowsers[bundleId] { return name }
        if let host = webAppHostBrowser(bundleId: bundleId) { return (supportedBrowsers[host] ?? host) + " App" }
        return bundleId
    }

    public static let safariSyntaxBrowsers: Set<String> = [
        "com.apple.Safari",
        "com.kagi.kagimacOS",
    ]

    public static func isExemptApp(bundleId: String?, pid: Int32, ownPid: Int32) -> Bool {
        if pid == ownPid {
            return true
        }
        guard let bundleId else {
            return false
        }
        return exemptBundleIds.contains(bundleId)
    }


    public static func evaluateApp(
        bundleId: String?,
        pid: Int32,
        ownPid: Int32,
        mode: FocusMode,
        apps: [String]
    ) -> RuleDecision {
        if isExemptApp(bundleId: bundleId, pid: pid, ownPid: ownPid) {
            return .allowed
        }
        guard let bundleId, !bundleId.isEmpty else {
            // System background processes without bundle ID are never disrupted.
            return .allowed
        }
        let matched = apps.contains(bundleId)
        switch mode {
        case .block:
            if apps.isEmpty {
                return .allowed
            }
            return matched ? .blocked : .allowed
        case .allow:
            return matched ? .allowed : .blocked
        }
    }

    public static func parseSitePattern(_ raw: String) -> NormalizedSitePattern? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.count <= 2048 else {
            return nil
        }
        // Reject wildcards, whitespace inside, credentials
        if trimmed.contains("*") || trimmed.contains("@") || trimmed.rangeOfCharacter(from: .whitespacesAndNewlines) != nil {
            return nil
        }

        let candidate: String
        if let schemeRange = trimmed.range(of: "://") {
            let scheme = trimmed[..<schemeRange.lowerBound].lowercased()
            guard scheme == "http" || scheme == "https" else {
                return nil
            }
            candidate = trimmed
        } else {
            // Reject other schemes like javascript:, about:, file:, mailto:
            if let colonIdx = trimmed.firstIndex(of: ":") {
                let beforeColon = trimmed[..<colonIdx]
                let afterColon = trimmed[trimmed.index(after: colonIdx)...]
                // Allow host:port only if afterColon begins with digits (and beforeColon has no slash)
                if beforeColon.contains("/") {
                    // colon is in path, okay
                } else {
                    let portPart = afterColon.prefix(while: { $0 != "/" && $0 != "?" && $0 != "#" })
                    if portPart.isEmpty || !portPart.allSatisfy(\.isNumber) {
                        return nil
                    }
                }
            }
            candidate = "https://\(trimmed)"
        }

        guard let components = URLComponents(string: candidate) else {
            return nil
        }
        if components.user != nil || components.password != nil {
            return nil
        }
        guard let rawHost = components.url?.host, !rawHost.isEmpty, (components.port ?? 0) <= 65535 else {
            return nil
        }

        var host = rawHost.lowercased()
        while host.hasSuffix(".") {
            host.removeLast()
        }
        guard isValidNormalizedHost(host) else {
            return nil
        }

        let normalizedPath = normalizePath(components.percentEncodedPath)
        return NormalizedSitePattern(host: host, path: normalizedPath)
    }

    public static func normalizeSitePattern(_ raw: String) -> String? {
        parseSitePattern(raw)?.canonical
    }

    public static func parseBrowserURL(_ raw: String) -> NormalizedSitePattern? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        guard let components = URLComponents(string: trimmed) else { return nil }
        guard let scheme = components.scheme?.lowercased(), scheme == "http" || scheme == "https" else {
            // Internal browser pages (about:, chrome:, arc:, safari-extension:, file:, etc.) are ignored
            return nil
        }
        guard let rawHost = components.url?.host, !rawHost.isEmpty, (components.port ?? 0) <= 65535 else {
            return nil
        }
        var host = rawHost.lowercased()
        while host.hasSuffix(".") {
            host.removeLast()
        }
        guard !host.isEmpty else { return nil }
        let path = normalizePath(components.percentEncodedPath)
        return NormalizedSitePattern(host: host, path: path)
    }

    public static func siteMatches(url: NormalizedSitePattern, pattern: NormalizedSitePattern) -> Bool {
        let hostMatch = (url.host == pattern.host) || url.host.hasSuffix("." + pattern.host)
        guard hostMatch else { return false }

        if pattern.path.isEmpty {
            return true
        }
        return url.path == pattern.path || url.path.hasPrefix(pattern.path + "/")
    }

    public static func evaluateSite(
        urlString: String,
        mode: FocusMode,
        patterns: [String]
    ) -> RuleDecision {
        guard let parsedURL = parseBrowserURL(urlString) else {
            // Internal browser pages or non-HTTP(S) URLs are ignored.
            return .allowed
        }
        let parsedPatterns = patterns.compactMap(parseSitePattern)
        switch mode {
        case .block:
            if parsedPatterns.isEmpty {
                return .allowed
            }
            return parsedPatterns.contains(where: { siteMatches(url: parsedURL, pattern: $0) }) ? .blocked : .allowed
        case .allow:
            return parsedPatterns.contains(where: { siteMatches(url: parsedURL, pattern: $0) }) ? .allowed : .blocked
        }
    }

    private static func normalizePath(_ rawPath: String) -> String {
        if rawPath.isEmpty || rawPath == "/" {
            return ""
        }
        var path = rawPath
        while path.count > 1 && path.hasSuffix("/") {
            path.removeLast()
        }
        if !path.hasPrefix("/") {
            path = "/" + path
        }
        return path == "/" ? "" : path
    }

    private static func isValidNormalizedHost(_ host: String) -> Bool {
        guard !host.isEmpty, host.count <= 253 else { return false }
        // Must be lowercase ASCII
        for scalar in host.unicodeScalars {
            let v = scalar.value
            let isLower = (v >= 97 && v <= 122)
            let isDigit = (v >= 48 && v <= 57)
            let isAllowedPunct = (v == 45 || v == 46) // '-' or '.'
            if !(isLower || isDigit || isAllowedPunct) {
                return false
            }
        }
        let labels = host.split(separator: ".", omittingEmptySubsequences: false)
        // Require at least two labels (e.g. example.com) or localhost
        if labels.count < 2 && host != "localhost" {
            return false
        }
        for label in labels {
            guard !label.isEmpty, label.count <= 63 else { return false }
            if label.hasPrefix("-") || label.hasSuffix("-") {
                return false
            }
        }
        return true
    }
}
