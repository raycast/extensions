import Foundation

/// One command-scoped process keeps its WindowServer and Accessibility connections between scans.
/// Like the browser sessions, it answers each JSON line on stdin with one JSON line on stdout.
enum DesktopSession {
  private struct Failure: Encodable {
    let error: String
    let code: Int
  }

  /// A failed request is a reply. Only a closed pipe ends the session.
  static func reply(to line: String) -> Data {
    do {
      let args = try JSONDecoder().decode([String].self, from: Data(line.utf8))
      switch args.first {
      case "desktop":
        return try MacOSWindowsHelper.handleDesktopSnapshot()
      case "ax-windows":
        return try MacOSWindowsHelper.handleAXWindows(args: Array(args.dropFirst()))
      default:
        throw NSError(domain: "DesktopSession", code: 1, userInfo: [NSLocalizedDescriptionKey: "Unknown command"])
      }
    } catch {
      let failure = error as NSError
      let reply = Failure(error: failure.localizedDescription, code: failure.code)
      return (try? JSONEncoder().encode(reply)) ?? Data(#"{"error":"Desktop helper failed","code":1}"#.utf8)
    }
  }

  static func run() async -> Never {
    // NSWorkspace updates its running applications only while the main run loop is idle at its
    // base level, which a main-actor job never returns to. Read requests elsewhere and answer
    // each one from the main queue, so the list is current when the next request arrives.
    Thread.detachNewThread {
      while let line = readLine() {
        DispatchQueue.main.async {
          autoreleasepool {
            FileHandle.standardOutput.write(reply(to: line) + Data([0x0A]))
          }
        }
      }
      // The extension closed the pipe. Leave after the requests it already sent.
      DispatchQueue.main.async { exit(0) }
    }
    return await withUnsafeContinuation { (_: UnsafeContinuation<Never, Never>) in }
  }
}
