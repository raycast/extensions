import CoreGraphics
import Foundation
import RaycastSwiftMacros

/// Whether Raycast may record the screen (Screen Recording permission). Checked before a cast starts, so a missing
/// permission is reported before anything is launched on the TV. When it's missing, macOS is asked to prompt for it
/// (only the first time), which also adds Raycast to the Screen Recording list in System Settings.
@raycast func screenCaptureAccess() -> Bool {
  CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess()
}

/// Captures and encodes the main display until stdin closes. This runs for the whole cast, so it isn't called through
/// the TypeScript proxy (which waits for the process to exit): assets/mirror.js spawns the binary as
/// `<binary> stream <config json>` and reads frames from file descriptor 3 (see FrameWriter).
@raycast func stream(config: StreamConfig) async throws {
  do {
    try await Streamer(config: config).run()
  } catch CaptureError.permission {
    logError(CaptureError.permission.localizedDescription)
    exit(3) // mirror.js reads exit code 3 as "Screen Recording permission denied"
  }
}
