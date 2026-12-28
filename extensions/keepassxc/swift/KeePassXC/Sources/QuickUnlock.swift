import LocalAuthentication
import RaycastSwiftMacros

/// Asks the device owner to authenticate with Touch ID, cancelling after 3 seconds
///
/// - Parameter reason: Why authentication is asked, shown in the system prompt
/// - Returns: Whether the owner authenticated, `false` if they cancelled, didn't answer or can't use Touch ID
@raycast func authenticate(reason: String) async -> Bool {
  nonisolated(unsafe) let context = LAContext()  // not Sendable, but invalidate() is thread-safe
  context.localizedFallbackTitle = ""  // no "Enter Password": its dialog would close Raycast
  Task {
    try? await Task.sleep(for: .seconds(3))
    context.invalidate()  // the prompt never closes by itself
  }
  return (try? await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason)) ?? false
}
