import CoreMedia
import Foundation

/// Writes encoded frames to file descriptor 3, which mirror.js reads.
///
/// Each message is a 24-byte header followed by the payload:
/// - byte 0: kind (0 = H.264 video, Annex B; 1 = Opus audio packet; 2 = Mac volume, JSON)
/// - byte 1: flags (bit 0 = key frame)
/// - bytes 4–7: payload length (UInt32, big-endian)
/// - bytes 8–15: capture time, ms on the host clock (Float64, big-endian)
/// - bytes 16–23: host clock now, at writing (Float64, big-endian). mirror.js uses it to map host time onto its own
///   clock; capture times are passed through unchanged, so frames keep their exact spacing.
final class FrameWriter {
  enum Kind: UInt8 {
    case video = 0
    case audio = 1
    case volume = 2
  }

  private let fd: Int32 = 3
  private let lock = NSLock()

  func write(_ kind: Kind, key: Bool, payload: Data, captured: CMTime) {
    var header = Data(count: 24)
    header[0] = kind.rawValue
    header[1] = key ? 1 : 0
    withUnsafeBytes(of: UInt32(payload.count).bigEndian) { header.replaceSubrange(4..<8, with: $0) }
    withUnsafeBytes(of: (captured.seconds * 1000).bitPattern.bigEndian) { header.replaceSubrange(8..<16, with: $0) }
    withUnsafeBytes(of: (hostTime().seconds * 1000).bitPattern.bigEndian) { header.replaceSubrange(16..<24, with: $0) }
    lock.lock()
    defer { lock.unlock() }
    writeAll(header)
    writeAll(payload)
  }

  private func writeAll(_ data: Data) {
    data.withUnsafeBytes { raw in
      var offset = 0
      while offset < raw.count {
        let n = Darwin.write(fd, raw.baseAddress! + offset, raw.count - offset)
        if n < 0 && errno == EINTR { continue }
        if n <= 0 { exit(0) } // mirror.js is gone
        offset += n
      }
    }
  }
}

/// The clock ScreenCaptureKit stamps samples with.
func hostTime() -> CMTime {
  CMClockGetTime(CMClockGetHostTimeClock())
}

func logError(_ message: String) {
  FileHandle.standardError.write(Data("\(message)\n".utf8))
}
