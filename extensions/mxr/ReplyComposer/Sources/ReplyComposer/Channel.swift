import Foundation
import RaycastSwiftMacros

struct ReplyContent: Decodable, Sendable {
    let body: String
    let subject: String
    let from: String
    let to: String
    let cc: String
    let bcc: String
    let original: String
    let replyAll: Bool
}

enum EditorError: Error {
    case unavailable
}

private func readReply(_ path: String) throws -> ReplyContent {
    var address = sockaddr_un()
    address.sun_family = sa_family_t(AF_UNIX)
    address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
    let bytes = Array(path.utf8) + [0]
    guard bytes.count <= MemoryLayout.size(ofValue: address.sun_path) else { throw EditorError.unavailable }
    withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes) }

    let descriptor = socket(AF_UNIX, SOCK_STREAM, 0)
    guard descriptor >= 0 else { throw EditorError.unavailable }
    let file = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
    let size = socklen_t(address.sun_len)
    let status = withUnsafePointer(to: &address) {
        $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(descriptor, $0, size) }
    }
    guard status == 0, let data = try file.readToEnd() else { throw EditorError.unavailable }
    return try JSONDecoder().decode(ReplyContent.self, from: data)
}

@raycast func editReply(channel: String) async throws -> ReplyResult {
    let reply = try readReply(channel)
    return await MainActor.run { ReplyWindow.present(reply) }
}
