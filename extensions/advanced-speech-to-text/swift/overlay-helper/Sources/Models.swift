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
            pasteDeeplink: "raycast://extensions/inakitajes/advanced-speech-to-text/paste-last-clean"
        )
    }
}

struct LaunchPasteContext: Codable {
    var text: String
    var cleanForClipboard: String
    var keepInClipboard: Bool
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

enum HistoryStoreError: LocalizedError, CustomStringConvertible {
    case lockFailed(Int32)
    case readFailed(String)
    case corruptedJSON

    var errorDescription: String? {
        switch self {
        case .lockFailed(let code):
            return "Could not acquire dictation history lock (errno \(code))."
        case .readFailed(let detail):
            return "Could not read saved dictation history: \(detail)"
        case .corruptedJSON:
            return "Saved dictation history file contains invalid JSON."
        }
    }

    var description: String {
        errorDescription ?? "Unknown dictation history error."
    }
}

enum AppPaths {
    private static var customBaseDir: URL?
    private static var customSocketPath: String?

    static func configure(supportDir: String, socketPath: String = "") {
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
        return FileManager.default.temporaryDirectory.appendingPathComponent("advanced-speech-to-text", isDirectory: true)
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
        baseDir.appendingPathComponent("history.lock")
    }

    static var logURL: URL {
        baseDir.appendingPathComponent("helper.log")
    }

    static func ensureBaseDir(at dir: URL? = nil) {
        try? FileManager.default.createDirectory(at: dir ?? baseDir, withIntermediateDirectories: true)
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

enum HistoryStore {
    private static let maxEntries = 300

    private static func withKernelFlock<T>(
        in baseDir: URL,
        exclusive: Bool,
        body: (URL) throws -> T
    ) throws -> T {
        AppPaths.ensureBaseDir(at: baseDir)
        let lockPath = baseDir.appendingPathComponent("history.lock").path
        let fd = open(lockPath, O_RDWR | O_CREAT, S_IRUSR | S_IWUSR)
        guard fd >= 0 else {
            throw HistoryStoreError.lockFailed(errno)
        }
        defer {
            _ = flock(fd, LOCK_UN)
            close(fd)
        }

        let op = exclusive ? LOCK_EX : LOCK_SH
        while flock(fd, op) != 0 {
            if errno == EINTR {
                continue
            }
            throw HistoryStoreError.lockFailed(errno)
        }

        let historyURL = baseDir.appendingPathComponent("history.json")
        return try body(historyURL)
    }

    private static func readItemsStrict(from historyURL: URL) throws -> [DictationHistoryItem] {
        guard FileManager.default.fileExists(atPath: historyURL.path) else {
            return []
        }
        let data: Data
        do {
            data = try Data(contentsOf: historyURL)
        } catch {
            throw HistoryStoreError.readFailed(error.localizedDescription)
        }

        let trimmed = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if trimmed.isEmpty {
            return []
        }

        do {
            return try JSONDecoder().decode([DictationHistoryItem].self, from: data)
        } catch {
            throw HistoryStoreError.corruptedJSON
        }
    }

    private static func writeItemsAtomic(_ items: [DictationHistoryItem], to historyURL: URL) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted]
        let data = try encoder.encode(items)
        try data.write(to: historyURL, options: .atomic)
        chmod(historyURL.path, 0o600)
    }

    static func readAll(in baseDir: URL = AppPaths.baseDir) throws -> [DictationHistoryItem] {
        return try withKernelFlock(in: baseDir, exclusive: false) { historyURL in
            try readItemsStrict(from: historyURL)
        }
    }

    static func append(
        cleanText: String,
        rawText: String,
        durationMs: Int,
        cleanupStyle: String,
        languageCode: String,
        in baseDir: URL = AppPaths.baseDir
    ) -> DictationHistoryItem {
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

        do {
            try withKernelFlock(in: baseDir, exclusive: true) { historyURL in
                var items: [DictationHistoryItem]
                do {
                    items = try readItemsStrict(from: historyURL)
                } catch {
                    let backupURL = baseDir.appendingPathComponent("history.corrupt.json")
                    try? FileManager.default.removeItem(at: backupURL)
                    try? FileManager.default.copyItem(at: historyURL, to: backupURL)
                    items = []
                }
                items.insert(entry, at: 0)
                if items.count > maxEntries {
                    items = Array(items.prefix(maxEntries))
                }
                try writeItemsAtomic(items, to: historyURL)
            }
        } catch {
            logHelper("HistoryStore.append failed: \(error.localizedDescription)")
        }

        return entry
    }

    static func updateCleanText(
        id: String,
        newCleanText: String,
        cleanupStyle: String?,
        in baseDir: URL = AppPaths.baseDir
    ) throws -> [DictationHistoryItem] {
        return try withKernelFlock(in: baseDir, exclusive: true) { historyURL in
            let trimmed = newCleanText.trimmingCharacters(in: .whitespacesAndNewlines)
            let wordCount = trimmed.split(whereSeparator: { $0.isWhitespace || $0.isNewline }).count
            let items = try readItemsStrict(from: historyURL).map { item -> DictationHistoryItem in
                guard item.id == id else { return item }
                var copy = item
                copy.cleanText = trimmed
                copy.wordCount = wordCount
                if let style = cleanupStyle, !style.isEmpty {
                    copy.cleanupStyle = style
                }
                return copy
            }
            try writeItemsAtomic(items, to: historyURL)
            return items
        }
    }

    static func deleteItem(id: String, in baseDir: URL = AppPaths.baseDir) throws -> [DictationHistoryItem] {
        return try withKernelFlock(in: baseDir, exclusive: true) { historyURL in
            let items = try readItemsStrict(from: historyURL).filter { $0.id != id }
            try writeItemsAtomic(items, to: historyURL)
            return items
        }
    }

    static func clearAll(in baseDir: URL = AppPaths.baseDir) throws {
        try withKernelFlock(in: baseDir, exclusive: true) { historyURL in
            try writeItemsAtomic([], to: historyURL)
        }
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
