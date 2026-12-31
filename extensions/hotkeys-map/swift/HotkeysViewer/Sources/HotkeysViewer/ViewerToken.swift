import Darwin
import Foundation

enum ViewerToken {
    // The Swift bridge gets only the path. The preference crosses a one-shot owner-only socket.
    static func read(from path: String) -> String? {
        guard !path.isEmpty else { return nil }
        var address = sockaddr_un()
        let pathBytes = path.utf8CString
        guard pathBytes.count <= MemoryLayout.size(ofValue: address.sun_path) else { return nil }
        withUnsafeMutableBytes(of: &address.sun_path) { dst in
            pathBytes.withUnsafeBytes { src in dst.copyBytes(from: src) }
        }
        address.sun_family = sa_family_t(AF_UNIX)
        address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        let fd = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { return nil }
        defer { Darwin.close(fd) }
        var timeout = timeval(tv_sec: 2, tv_usec: 0)
        guard setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout,
                         socklen_t(MemoryLayout<timeval>.size)) == 0 else { return nil }
        let connected = withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                Darwin.connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
            }
        }
        guard connected == 0 else { return nil }

        var token = [UInt8]()
        var buffer = [UInt8](repeating: 0, count: 1024)
        while true {
            let count = buffer.withUnsafeMutableBytes { Darwin.read(fd, $0.baseAddress, $0.count) }
            if count == 0 { break }
            guard count > 0, token.count + count <= 8192 else { return nil }
            token.append(contentsOf: buffer.prefix(count))
        }
        guard !token.isEmpty, token.allSatisfy({ (33...126).contains($0) }) else { return nil }
        return String(decoding: token, as: UTF8.self)
    }
}
