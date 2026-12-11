import Foundation
import RaycastSwiftMacros

/// Prints as its message (thrown errors reach TypeScript via `print(error)`).
struct ToggleError: Error, CustomStringConvertible {
    let description: String
}

@raycast func toggleNoiseCancellation() throws -> String {
    guard let name = defaultOutputName() else { throw ToggleError(description: "Default audio output unavailable.") }
    do {
        if name.localizedCaseInsensitiveContains("Bose") { return try toggleBoseNative() }
        if name.localizedCaseInsensitiveContains("AirPods") { return try toggleNoise() }
    } catch NativeBoseError.unavailable(let reason), NativeBoseError.failed(let reason) {
        throw ToggleError(description: reason)
    } catch {
        throw ToggleError(description: error.localizedDescription)
    }
    return outputGuidance(name)
}
