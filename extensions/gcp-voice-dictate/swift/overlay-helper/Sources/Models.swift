import Darwin
import Foundation
import SwiftUI

struct SessionConfig: Codable {
    var apiKey: String
    var finishBehavior: String // "auto_paste" | "review_first"
    var cleanupStyle: String   // "smart" | "agent_prompt" | "verbatim"
    var languageCode: String   // "auto" or BCP-47 e.g. "en-US"
    var customVocabulary: [String]
    var keepInClipboard: Bool
    var appendTrailingSpace: Bool?
    var pasteDeeplink: String?

    static var placeholder: SessionConfig {
        SessionConfig(
            apiKey: "",
            finishBehavior: "auto_paste",
            cleanupStyle: "smart",
            languageCode: "auto",
            customVocabulary: ["Raycast", "OpenCode", "GCP", "Vertex AI", "TypeScript"],
            keepInClipboard: true,
            appendTrailingSpace: true,
            pasteDeeplink: "raycast://extensions/abrar_fahim/gcp-voice-dictate/paste-last-clean"
        )
    }
}

struct PendingPastePayload: Codable {
    var text: String
    var cleanForClipboard: String
    var keepInClipboard: Bool
    var createdAtMs: Int64
}

struct IPCCommand: Codable {
    var cmd: String // "ping" | "status" | "toggle" | "start" | "stop" | "cancel" | "reset_position" | "demo" | "quit"
    var performPasteInHelper: Bool?
    var config: SessionConfig?
    var demoText: String?
}

struct IPCResult: Codable {
    var ok: Bool
    var action: String
    var state: String
    var cleanText: String?
    var rawText: String?
    var durationMs: Int?
    var finishBehavior: String?
    var keepInClipboard: Bool?
    var error: String?
    var pid: Int32?
}

struct DictationHistoryItem: Codable, Identifiable {
    var id: String
    var createdAt: String
    var durationMs: Int
    var cleanText: String
    var rawText: String
    var cleanupStyle: String
    var languageCode: String
    var wordCount: Int
}

enum AppPaths {
    private static var customBaseDir: URL?
    private static var customSocketPath: String?

    static func configure(supportDir: String, socketPath: String) {
        if !supportDir.isEmpty {
            customBaseDir = URL(fileURLWithPath: supportDir, isDirectory: true)
        }
        if !socketPath.isEmpty {
            customSocketPath = socketPath
        }
    }

    static var baseDir: URL {
        if let custom = customBaseDir {
            return custom
        }
        let home = FileManager.default.homeDirectoryForCurrentUser
        return home.appendingPathComponent(".gcp-voice-dictate", isDirectory: true)
    }

    static var socketPath: String {
        if let custom = customSocketPath, !custom.isEmpty {
            return custom
        }
        return baseDir.appendingPathComponent("ctl.sock").path
    }

    static var workerLockURL: URL {
        baseDir.appendingPathComponent("worker.lock")
    }

    static var historyURL: URL {
        baseDir.appendingPathComponent("history.json")
    }

    static var historyLockURL: URL {
        baseDir.appendingPathComponent("history.json.lock")
    }

    static var pendingPasteURL: URL {
        baseDir.appendingPathComponent("pending-paste.json")
    }

    static var logURL: URL {
        baseDir.appendingPathComponent("helper.log")
    }

    static func ensureBaseDir() {
        try? FileManager.default.createDirectory(at: baseDir, withIntermediateDirectories: true)
    }
}

func runOnMainRunLoop(_ block: @escaping () -> Void) {
    if Thread.isMainThread {
        block()
        return
    }
    let rl = CFRunLoopGetMain()
    CFRunLoopPerformBlock(rl, CFRunLoopMode.commonModes.rawValue, block)
    CFRunLoopWakeUp(rl)
}

@discardableResult
func scheduleOnMainRunLoop(after seconds: TimeInterval, _ block: @escaping () -> Void) -> Timer {
    let timer = Timer(timeInterval: seconds, repeats: false) { _ in
        block()
    }
    if Thread.isMainThread {
        RunLoop.main.add(timer, forMode: .common)
    } else {
        runOnMainRunLoop {
            RunLoop.main.add(timer, forMode: .common)
        }
    }
    return timer
}

func logHelper(_ message: String) {
    AppPaths.ensureBaseDir()
    let logURL = AppPaths.logURL
    let maxBytes: UInt64 = 512 * 1024

    if let attrs = try? FileManager.default.attributesOfItem(atPath: logURL.path),
       let size = attrs[.size] as? UInt64,
       size > maxBytes {
        let rotatedURL = AppPaths.baseDir.appendingPathComponent("helper.log.1")
        try? FileManager.default.removeItem(at: rotatedURL)
        try? FileManager.default.moveItem(at: logURL, to: rotatedURL)
    }

    let timestamp = ISO8601DateFormatter().string(from: Date())
    let line = "[\(timestamp)] \(message)\n"
    if let data = line.data(using: .utf8) {
        if FileManager.default.fileExists(atPath: logURL.path) {
            if let handle = try? FileHandle(forWritingTo: logURL) {
                _ = try? handle.seekToEnd()
                try? handle.write(contentsOf: data)
                try? handle.close()
            }
        } else {
            try? data.write(to: logURL)
            chmod(logURL.path, 0o600)
        }
    }
}

enum CrossProcessFileLock {
    private static let staleThresholdMs: Int64 = 10_000

    static func withLock<T>(lockURL: URL, body: () throws -> T) rethrows -> T {
        AppPaths.ensureBaseDir()
        let path = lockURL.path
        var acquired = false

        for _ in 0..<120 {
            let fd = open(path, O_CREAT | O_EXCL | O_WRONLY, S_IRUSR | S_IWUSR)
            if fd >= 0 {
                let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
                let stamp = "\(getpid()):\(nowMs)"
                stamp.withCString { ptr in
                    _ = write(fd, ptr, strlen(ptr))
                }
                close(fd)
                acquired = true
                break
            }

            if errno == EEXIST {
                cleanStaleLockIfNeeded(at: lockURL)
            }
            usleep(15_000) // 15ms retry
        }

        defer {
            if acquired {
                unlink(path)
            }
        }

        return try body()
    }

    private static func cleanStaleLockIfNeeded(at lockURL: URL) {
        guard let content = try? String(contentsOf: lockURL, encoding: .utf8) else {
            return
        }
        let parts = content.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: ":")
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)

        if parts.count == 2,
           let pid = Int32(parts[0]),
           let createdMs = Int64(parts[1]) {
            let processAlive = (kill(pid, 0) == 0 || errno == EPERM)
            if !processAlive || (nowMs - createdMs > staleThresholdMs) {
                unlink(lockURL.path)
            }
        } else if let attrs = try? FileManager.default.attributesOfItem(atPath: lockURL.path),
                  let modDate = attrs[.modificationDate] as? Date,
                  Date().timeIntervalSince(modDate) > 10 {
            unlink(lockURL.path)
        }
    }
}

enum HistoryStore {
    private static let maxEntries = 300

    static func append(
        cleanText: String,
        rawText: String,
        durationMs: Int,
        cleanupStyle: String,
        languageCode: String
    ) -> DictationHistoryItem {
        return CrossProcessFileLock.withLock(lockURL: AppPaths.historyLockURL) {
            AppPaths.ensureBaseDir()
            var items = loadAllUnsafe()

            let trimmedClean = cleanText.trimmingCharacters(in: .whitespacesAndNewlines)
            let trimmedRaw = rawText.trimmingCharacters(in: .whitespacesAndNewlines)
            let words = trimmedClean.split(whereSeparator: { $0.isWhitespace || $0.isNewline }).count

            let entry = DictationHistoryItem(
                id: UUID().uuidString,
                createdAt: ISO8601DateFormatter().string(from: Date()),
                durationMs: max(durationMs, 0),
                cleanText: trimmedClean,
                rawText: trimmedRaw.isEmpty ? trimmedClean : trimmedRaw,
                cleanupStyle: cleanupStyle,
                languageCode: languageCode,
                wordCount: words
            )

            items.insert(entry, at: 0)
            if items.count > maxEntries {
                items = Array(items.prefix(maxEntries))
            }

            let encoder = JSONEncoder()
            encoder.outputFormatting = [.prettyPrinted]
            if let data = try? encoder.encode(items) {
                try? data.write(to: AppPaths.historyURL, options: .atomic)
                chmod(AppPaths.historyURL.path, 0o600)
            }
            return entry
        }
    }

    private static func loadAllUnsafe() -> [DictationHistoryItem] {
        guard FileManager.default.fileExists(atPath: AppPaths.historyURL.path),
              let data = try? Data(contentsOf: AppPaths.historyURL),
              !data.isEmpty
        else {
            return []
        }
        if let decoded = try? JSONDecoder().decode([DictationHistoryItem].self, from: data) {
            return decoded
        }
        let backupURL = AppPaths.baseDir.appendingPathComponent("history.corrupt.json")
        try? FileManager.default.removeItem(at: backupURL)
        try? FileManager.default.copyItem(at: AppPaths.historyURL, to: backupURL)
        return []
    }
}

enum OverlayPhase: Equatable {
    case hidden
    case listening
    case cleaning
    case review
    case completed(message: String)
    case error(message: String)

    var stateName: String {
        switch self {
        case .hidden: return "idle"
        case .listening: return "listening"
        case .cleaning: return "cleaning"
        case .review: return "review"
        case .completed: return "completed"
        case .error: return "error"
        }
    }
}

final class OverlayViewModel: ObservableObject {
    static let barCount = 16

    @Published var phase: OverlayPhase = .hidden
    @Published var liveTranscript: String = ""
    @Published var cleanTranscript: String = ""
    @Published var rawTranscript: String = ""
    @Published var showingRawInReview: Bool = false
    @Published var waveformBars: [CGFloat] = Array(repeating: 0.12, count: OverlayViewModel.barCount)
    @Published var elapsedSeconds: Int = 0
    @Published var streamConnected: Bool = false
    @Published var streamFallbackMode: Bool = false

    var onFinishRequested: (() -> Void)?
    var onCancelRequested: (() -> Void)?
    var onReviewPasteRequested: (() -> Void)?
    var onReviewCopyRequested: (() -> Void)?
    var onReviewToggleRawRequested: (() -> Void)?

    func resetForListening() {
        liveTranscript = ""
        cleanTranscript = ""
        rawTranscript = ""
        showingRawInReview = false
        elapsedSeconds = 0
        streamConnected = false
        streamFallbackMode = false
        waveformBars = Array(repeating: 0.12, count: Self.barCount)
        phase = .listening
    }
}
