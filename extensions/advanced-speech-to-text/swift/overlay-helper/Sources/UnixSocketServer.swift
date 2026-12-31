import Darwin
import Foundation

final class UnixSocketServer {
    typealias ReplyHandler = (IPCResult) -> Bool

    private let socketPath: String
    private let expectedSecret: String
    private var listenFD: Int32 = -1
    private var acceptSource: DispatchSourceRead?
    private let serverQueue = DispatchQueue(label: "com.abrarfahim.gcp-voice-overlay.ipc", qos: .userInteractive)
    private static let maxRequestBytes = 256 * 1024

    var onCommand: ((IPCCommand, @escaping ReplyHandler) -> Void)?

    init(socketPath: String, expectedSecret: String) {
        self.socketPath = socketPath
        self.expectedSecret = expectedSecret
    }

    func start() throws {
        stop()
        AppPaths.ensureBaseDir()

        let socketURL = URL(fileURLWithPath: socketPath)
        let parentDir = socketURL.deletingLastPathComponent()
        try AppPaths.ensureVerifiedPrivateDirectory(at: parentDir)

        unlink(socketPath)

        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else {
            throw NSError(domain: "UnixSocketServer", code: Int(errno), userInfo: [NSLocalizedDescriptionKey: "socket() failed"])
        }

        var addr = sockaddr_un()
        addr.sun_family = sa_family_t(AF_UNIX)
        let maxLen = MemoryLayout.size(ofValue: addr.sun_path)
        let pathBytes = socketPath.utf8CString
        guard pathBytes.count < maxLen else {
            close(fd)
            throw NSError(domain: "UnixSocketServer", code: -1, userInfo: [NSLocalizedDescriptionKey: "Socket path too long"])
        }

        withUnsafeMutablePointer(to: &addr.sun_path) { ptr in
            ptr.withMemoryRebound(to: CChar.self, capacity: maxLen) { dest in
                for (i, ch) in pathBytes.enumerated() {
                    dest[i] = ch
                }
            }
        }

        let previousUmask = umask(0o077)
        let bindResult = withUnsafePointer(to: &addr) { ptr -> Int32 in
            ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockAddrPtr in
                bind(fd, sockAddrPtr, socklen_t(MemoryLayout<sockaddr_un>.size))
            }
        }
        _ = umask(previousUmask)

        guard bindResult == 0 else {
            let errCode = Int(errno)
            close(fd)
            throw NSError(domain: "UnixSocketServer", code: errCode, userInfo: [NSLocalizedDescriptionKey: "bind() failed (\(errCode))"])
        }

        _ = chmod(socketPath, 0o600)

        guard listen(fd, 16) == 0 else {
            let errCode = Int(errno)
            close(fd)
            unlink(socketPath)
            throw NSError(domain: "UnixSocketServer", code: errCode, userInfo: [NSLocalizedDescriptionKey: "listen() failed (\(errCode))"])
        }

        let flags = fcntl(fd, F_GETFL, 0)
        _ = fcntl(fd, F_SETFL, flags | O_NONBLOCK)

        self.listenFD = fd

        let source = DispatchSource.makeReadSource(fileDescriptor: fd, queue: serverQueue)
        source.setEventHandler { [weak self] in
            self?.acceptPendingClients()
        }
        source.setCancelHandler { [socketPath] in
            close(fd)
            unlink(socketPath)
        }
        self.acceptSource = source
        source.resume()
        logHelper("UnixSocketServer listening at \(socketPath)")
    }

    func stop() {
        if let source = acceptSource {
            acceptSource = nil
            source.cancel()
        } else if listenFD >= 0 {
            close(listenFD)
            unlink(socketPath)
        }
        listenFD = -1
    }

    private func acceptPendingClients() {
        while listenFD >= 0 {
            var clientAddr = sockaddr_un()
            var clientLen = socklen_t(MemoryLayout<sockaddr_un>.size)
            let clientFD = withUnsafeMutablePointer(to: &clientAddr) { ptr -> Int32 in
                ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockPtr in
                    accept(listenFD, sockPtr, &clientLen)
                }
            }

            if clientFD < 0 {
                break
            }

            // Verify kernel peer credentials (EUID must match this user)
            var peerUID: uid_t = 0
            var peerGID: gid_t = 0
            guard getpeereid(clientFD, &peerUID, &peerGID) == 0, peerUID == geteuid() else {
                logHelper("Rejected IPC connection from unauthorized peer uid (\(peerUID))")
                close(clientFD)
                continue
            }

            // On macOS/BSD, accepted sockets inherit O_NONBLOCK from listenFD — clear it for blocking read/write
            let clientFlags = fcntl(clientFD, F_GETFL, 0)
            if clientFlags >= 0 {
                _ = fcntl(clientFD, F_SETFL, clientFlags & ~O_NONBLOCK)
            }

            // Prevent SIGPIPE on disconnected client sockets
            var one: Int32 = 1
            setsockopt(clientFD, SOL_SOCKET, SO_NOSIGPIPE, &one, socklen_t(MemoryLayout<Int32>.size))

            DispatchQueue.global(qos: .userInteractive).async { [weak self] in
                self?.handleClientConnection(fd: clientFD)
            }
        }
    }

    private func handleClientConnection(fd: Int32) {
        var incoming = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)

        while incoming.count < Self.maxRequestBytes {
            let bytesRead = read(fd, &buffer, buffer.count)
            if bytesRead > 0 {
                incoming.append(buffer, count: bytesRead)
                if incoming.contains(0x0A) { // newline delimiter
                    break
                }
            } else if bytesRead < 0 && errno == EINTR {
                continue
            } else {
                break
            }
        }

        let lineData: Data
        if let nlIndex = incoming.firstIndex(of: 0x0A) {
            lineData = incoming.prefix(upTo: nlIndex)
        } else {
            lineData = incoming
        }

        guard !lineData.isEmpty,
              let command = try? JSONDecoder().decode(IPCCommand.self, from: lineData)
        else {
            let errResp = IPCResult(ok: false, action: "error", state: "unknown", error: "Malformed IPC JSON")
            _ = Self.writeResponse(errResp, to: fd)
            close(fd)
            return
        }

        guard let nonce = command.nonce,
              !nonce.isEmpty,
              IPCAuthenticator.verifyClientToken(command.authToken, expectedSecret: expectedSecret)
        else {
            logHelper("Rejected IPC command '\(command.cmd)' with invalid auth token")
            let errResp = IPCResult(ok: false, action: "error", state: "unauthorized", error: "Unauthorized IPC request")
            _ = Self.writeResponse(errResp, to: fd)
            close(fd)
            return
        }

        guard let handler = onCommand else {
            var errResp = IPCResult(ok: false, action: "error", state: "unknown", error: "No command handler")
            errResp.authProof = IPCAuthenticator.signResult(errResp, nonce: nonce, secret: expectedSecret)
            _ = Self.writeResponse(errResp, to: fd)
            close(fd)
            return
        }

        let secret = expectedSecret
        handler(command) { result in
            var signedResult = result
            signedResult.authProof = IPCAuthenticator.signResult(result, nonce: nonce, secret: secret)
            let delivered = Self.writeResponse(signedResult, to: fd)
            close(fd)
            return delivered
        }
    }

    @discardableResult
    private static func writeResponse(_ result: IPCResult, to fd: Int32) -> Bool {
        guard var data = try? JSONEncoder().encode(result) else { return false }
        data.append(0x0A)
        return data.withUnsafeBytes { rawBuf -> Bool in
            guard let base = rawBuf.baseAddress else { return false }
            var totalWritten = 0
            while totalWritten < data.count {
                let written = write(fd, base.advanced(by: totalWritten), data.count - totalWritten)
                if written < 0 && errno == EINTR {
                    continue
                }
                if written <= 0 {
                    return false
                }
                totalWritten += written
            }
            return totalWritten == data.count
        }
    }
}
