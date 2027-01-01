import CryptoKit
import Darwin
import Foundation
import Security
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
    var historyWarning: String?
    var error: String?
    var pid: Int32?
}

struct IPCClientHello: Codable {
    var clientNonce: String
}

struct IPCServerHello: Codable {
    var serverNonce: String
    var serverProof: String
}

struct IPCEncryptedEnvelope: Codable {
    var iv: String
    var ciphertext: String
    var tag: String
}

enum HistoryStoreError: LocalizedError, CustomStringConvertible {
    case lockFailed(Int32)
    case readFailed(String)
    case corruptedJSON
    case backupFailed(String)

    var errorDescription: String? {
        switch self {
        case .lockFailed(let code):
            return "Could not acquire dictation history lock (errno \(code))."
        case .readFailed(let detail):
            return "Could not read saved dictation history: \(detail)"
        case .corruptedJSON:
            return "Saved dictation history file contains invalid JSON."
        case .backupFailed(let detail):
            return "Could not back up corrupted dictation history safely: \(detail)"
        }
    }

    var description: String {
        errorDescription ?? "Unknown dictation history error."
    }
}

enum IPCAuthError: LocalizedError {
    case unsafeDirectory(String)
    case invalidSecretFile(String)

    var errorDescription: String? {
        switch self {
        case .unsafeDirectory(let detail):
            return detail
        case .invalidSecretFile(let detail):
            return detail
        }
    }
}

enum IPCAuthenticator {
    private static let domainServerHello = "ASTT-SERVER-HELLO-V1"
    private static let hkdfInfoC2S = "ASTT-IPC-C2S-AES256GCM-V1"
    private static let hkdfInfoS2C = "ASTT-IPC-S2C-AES256GCM-V1"
    private static let aadClientCmd = "ASTT-CLIENT-CMD-AEAD-V1"
    private static let aadServerResult = "ASTT-SERVER-RESULT-AEAD-V1"

    static func loadSecret(from secretURL: URL) throws -> String {
        let path = secretURL.path
        var st = stat()
        guard lstat(path, &st) == 0 else {
            throw IPCAuthError.invalidSecretFile("IPC secret file does not exist at \(path)")
        }
        guard (st.st_mode & S_IFMT) == S_IFREG else {
            throw IPCAuthError.invalidSecretFile("IPC secret file is not a regular file")
        }
        guard st.st_uid == geteuid() else {
            throw IPCAuthError.invalidSecretFile("IPC secret file uid mismatch (\(st.st_uid))")
        }
        guard (st.st_mode & 0o077) == 0 else {
            throw IPCAuthError.invalidSecretFile("IPC secret file permissions are not user-private (0600)")
        }

        let raw = try String(contentsOf: secretURL, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
        guard raw.count == 64, raw.allSatisfy({ $0.isHexDigit }) else {
            throw IPCAuthError.invalidSecretFile("IPC secret file does not contain a valid 256-bit hex secret")
        }
        return raw.lowercased()
    }

    static func isValidNonceHex(_ nonce: String) -> Bool {
        nonce.count == 32 && nonce.allSatisfy { $0.isHexDigit }
    }

    static func generateRandomHex(byteCount: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: byteCount)
        if SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) != errSecSuccess {
            var rng = SystemRandomNumberGenerator()
            for idx in bytes.indices {
                bytes[idx] = UInt8.random(in: 0...255, using: &rng)
            }
        }
        return bytesToHex(Data(bytes))
    }

    static func generateNonceHex() -> String {
        generateRandomHex(byteCount: 16)
    }

    private static func bytesToHex(_ data: Data) -> String {
        data.map { String(format: "%02x", $0) }.joined()
    }

    private static func hexToBytes(_ hex: String) -> Data? {
        guard hex.count % 2 == 0 else { return nil }
        var data = Data(capacity: hex.count / 2)
        var index = hex.startIndex
        while index < hex.endIndex {
            let nextIndex = hex.index(index, offsetBy: 2)
            guard let byte = UInt8(hex[index..<nextIndex], radix: 16) else {
                return nil
            }
            data.append(byte)
            index = nextIndex
        }
        return data
    }

    private static func deriveDirectionalKey(
        secretHex: String,
        clientNonceHex: String,
        serverNonceHex: String,
        infoLabel: String
    ) -> SymmetricKey? {
        guard let secretBytes = hexToBytes(secretHex),
              secretBytes.count == 32,
              let clientNonceBytes = hexToBytes(clientNonceHex),
              clientNonceBytes.count == 16,
              let serverNonceBytes = hexToBytes(serverNonceHex),
              serverNonceBytes.count == 16
        else {
            return nil
        }

        var salt = Data(capacity: 32)
        salt.append(clientNonceBytes)
        salt.append(serverNonceBytes)

        return HKDF<SHA256>.deriveKey(
            inputKeyMaterial: SymmetricKey(data: secretBytes),
            salt: salt,
            info: Data(infoLabel.utf8),
            outputByteCount: 32
        )
    }

    static func signServerHello(clientNonce: String, serverNonce: String, secret: String) -> String? {
        guard let secretBytes = hexToBytes(secret), secretBytes.count == 32 else {
            return nil
        }
        let message = [domainServerHello, clientNonce, serverNonce].joined(separator: "\n")
        let key = SymmetricKey(data: secretBytes)
        let mac = HMAC<SHA256>.authenticationCode(for: Data(message.utf8), using: key)
        return mac.map { String(format: "%02x", $0) }.joined()
    }

    static func openClientCommand(
        envelope: IPCEncryptedEnvelope,
        clientNonce: String,
        serverNonce: String,
        secret: String
    ) -> Data? {
        guard envelope.iv.count == 24,
              envelope.tag.count == 32,
              envelope.ciphertext.count >= 2,
              envelope.ciphertext.count % 2 == 0,
              let ivData = hexToBytes(envelope.iv),
              let ciphertextData = hexToBytes(envelope.ciphertext),
              let tagData = hexToBytes(envelope.tag),
              let key = deriveDirectionalKey(
                  secretHex: secret,
                  clientNonceHex: clientNonce,
                  serverNonceHex: serverNonce,
                  infoLabel: hkdfInfoC2S
              ),
              let gcmNonce = try? AES.GCM.Nonce(data: ivData),
              let sealedBox = try? AES.GCM.SealedBox(nonce: gcmNonce, ciphertext: ciphertextData, tag: tagData)
        else {
            return nil
        }

        let aad = Data([aadClientCmd, clientNonce, serverNonce].joined(separator: "\n").utf8)
        return try? AES.GCM.open(sealedBox, using: key, authenticating: aad)
    }

    static func sealServerResult(
        payloadData: Data,
        clientNonce: String,
        serverNonce: String,
        secret: String
    ) -> IPCEncryptedEnvelope? {
        guard let key = deriveDirectionalKey(
                  secretHex: secret,
                  clientNonceHex: clientNonce,
                  serverNonceHex: serverNonce,
                  infoLabel: hkdfInfoS2C
              ),
              let ivData = hexToBytes(generateRandomHex(byteCount: 12)),
              let gcmNonce = try? AES.GCM.Nonce(data: ivData)
        else {
            return nil
        }

        let aad = Data([aadServerResult, clientNonce, serverNonce].joined(separator: "\n").utf8)
        guard let sealedBox = try? AES.GCM.seal(payloadData, using: key, nonce: gcmNonce, authenticating: aad) else {
            return nil
        }

        return IPCEncryptedEnvelope(
            iv: bytesToHex(ivData),
            ciphertext: bytesToHex(sealedBox.ciphertext),
            tag: bytesToHex(sealedBox.tag)
        )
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
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Caches", isDirectory: true)
        return caches.appendingPathComponent("com.raycast.astt", isDirectory: true)
    }

    static var socketPath: String {
        if let custom = customSocketPath, !custom.isEmpty {
            return custom
        }
        return baseDir.appendingPathComponent("s.sock").path
    }

    static var ipcSecretURL: URL {
        baseDir.appendingPathComponent("ipc.secret")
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
        let target = dir ?? baseDir
        try? FileManager.default.createDirectory(
            at: target,
            withIntermediateDirectories: true,
            attributes: [.posixPermissions: 0o700]
        )
        _ = chmod(target.path, S_IRWXU)
    }

    static func ensureVerifiedPrivateDirectory(at dir: URL) throws {
        let path = dir.path
        if path == "/tmp" || path.hasPrefix("/tmp/") || path == "/private/tmp" || path.hasPrefix("/private/tmp/") {
            throw IPCAuthError.unsafeDirectory("Refusing to place IPC socket inside shared /tmp directory: \(path)")
        }

        try FileManager.default.createDirectory(
            at: dir,
            withIntermediateDirectories: true,
            attributes: [.posixPermissions: 0o700]
        )

        var st = stat()
        guard lstat(path, &st) == 0 else {
            throw IPCAuthError.unsafeDirectory("Could not lstat IPC directory: \(path)")
        }
        guard (st.st_mode & S_IFMT) == S_IFDIR else {
            throw IPCAuthError.unsafeDirectory("IPC directory is a symlink or non-directory: \(path)")
        }
        guard st.st_uid == geteuid() else {
            throw IPCAuthError.unsafeDirectory("IPC directory uid mismatch (\(st.st_uid)): \(path)")
        }
        if (st.st_mode & 0o077) != 0 {
            _ = chmod(path, S_IRWXU)
            var verifySt = stat()
            guard lstat(path, &verifySt) == 0, (verifySt.st_mode & 0o077) == 0 else {
                throw IPCAuthError.unsafeDirectory("Failed to enforce 0700 permissions on IPC directory: \(path)")
            }
        }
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

    @discardableResult
    static func append(
        cleanText: String,
        rawText: String,
        durationMs: Int,
        cleanupStyle: String,
        languageCode: String,
        in baseDir: URL = AppPaths.baseDir
    ) throws -> DictationHistoryItem {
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

        try withKernelFlock(in: baseDir, exclusive: true) { historyURL in
            var items: [DictationHistoryItem]
            do {
                items = try readItemsStrict(from: historyURL)
            } catch HistoryStoreError.corruptedJSON {
                let stamp = ISO8601DateFormatter()
                    .string(from: Date())
                    .replacingOccurrences(of: ":", with: "-")
                let suffix = UUID().uuidString.prefix(8)
                let backupURL = baseDir.appendingPathComponent("history.corrupt.\(stamp)-\(suffix).json")
                do {
                    try FileManager.default.copyItem(at: historyURL, to: backupURL)
                    _ = chmod(backupURL.path, 0o600)
                } catch {
                    throw HistoryStoreError.backupFailed(error.localizedDescription)
                }
                guard FileManager.default.fileExists(atPath: backupURL.path) else {
                    throw HistoryStoreError.backupFailed("Backup file was not created at \(backupURL.lastPathComponent)")
                }
                logHelper("Backed up corrupted history.json to \(backupURL.lastPathComponent)")
                items = []
            }
            items.insert(entry, at: 0)
            if items.count > maxEntries {
                items = Array(items.prefix(maxEntries))
            }
            try writeItemsAtomic(items, to: historyURL)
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
    @Published var historyPersistenceWarning: String? = nil

    var onFinishRequested: (() -> Void)?
    var onCancelRequested: (() -> Void)?
    var onReviewPasteRequested: (() -> Void)?
    var onReviewCopyRequested: (() -> Void)?
    var onReviewToggleRawRequested: (() -> Void)?
    var onReviewRetrySaveRequested: (() -> Void)?

    func resetForListening() {
        liveTranscript = ""
        cleanTranscript = ""
        rawTranscript = ""
        showingRawInReview = false
        elapsedSeconds = 0
        streamConnected = false
        streamFallbackMode = false
        historyPersistenceWarning = nil
        waveformBars = Array(repeating: 0.12, count: Self.barCount)
        phase = .listening
    }
}
