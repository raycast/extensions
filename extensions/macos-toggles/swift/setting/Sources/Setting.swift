import Foundation
import RaycastSwiftMacros

// The Raycast Swift bridge prints thrown errors to stderr. Keep that text suitable for a toast.
struct SettingError: LocalizedError, CustomStringConvertible {
  let description: String

  init(_ message: String) {
    description = message
  }

  var errorDescription: String? { description }
}

struct Setting {
  let read: () throws -> Bool
  let write: (Bool) throws -> Void

  func toggle() throws -> Bool {
    let next = try !read()
    try write(next)
    return next
  }

  // Only the command ID crosses the bridge. Preference keys and symbol names are fixed here.
  static func resolve(_ command: String) throws -> Setting {
    switch command {
    case "toggle-mono-audio":
      return try flag(
        .universalAccess, "UAPlayStereoAsMonoIsEnabled", "UAPlayStereoAsMonoSetEnabled",
        supported: "UAPlayStereoAsMonoIsSupported")
    case "toggle-audio-descriptions":
      return try audioDescriptions()
    case "toggle-background-sounds-auto-stop":
      return try backgroundSoundsAutoStop()
    case "toggle-screen-flash-alerts":
      return try flag(.universalAccess, "UAFlashScreenIsEnabled", "UAFlashScreenSetEnabled")
    case "toggle-speak-selection":
      return try flag(.universalAccess, "UASpeakSelectionIsEnabled", "UASpeakSelectionSetEnabled")
    case "toggle-speak-announcements":
      return try flag(.universalAccess, "UASpokenAlertsIsEnabled", "UASpokenAlertsSetEnabled")
    case "toggle-prefer-closed-captions":
      return try flag(
        .universalAccess, "UAPreferAccessibilityCaptionsIsEnabled", "UAPreferAccessibilityCaptionsSetEnabled")
    case "toggle-subtitles-when-muted":
      return try flag(.accessibility, "_AXSAutomaticSubtitlesShowWhenMuted", "_AXSSetAutomaticSubtitlesShowWhenMuted")
    case "toggle-subtitles-on-skip-back":
      return try flag(.accessibility, "_AXSAutomaticSubtitlesShowOnSkipBack", "_AXSSetAutomaticSubtitlesShowOnSkipBack")
    case "toggle-subtitles-language-mismatch":
      return try flag(
        .accessibility, "_AXSAutomaticSubtitlesShowWhenLanguageMismatch",
        "_AXSSetAutomaticSubtitlesShowWhenLanguageMismatch")
    case "toggle-animated-images":
      return try flag(
        .accessibility, "_AXSReduceMotionAutoplayAnimatedImagesEnabled",
        "_AXSSetReduceMotionAutoplayAnimatedImagesEnabled")
    case "toggle-dim-flashing-lights":
      #if arch(arm64)
        return try flag(.accessibility, "_AXSPhotosensitiveMitigationEnabled", "_AXSPhotosensitiveMitigationSetEnabled")
      #else
        throw SettingError("Dim Flashing Lights requires Apple silicon.")
      #endif
    case "toggle-non-blinking-cursor":
      return try flag(
        .accessibility, "_AXSPrefersNonBlinkingCursorIndicator", "_AXSSetPrefersNonBlinkingCursorIndicator")
    case "toggle-prefer-horizontal-text":
      return try flag(.accessibility, "_AXSPrefersHorizontalTextLayout", "_AXSSetPrefersHorizontalTextLayout")
    case "toggle-menu-bar-background":
      return try menuBarBackground()
    case "toggle-inline-predictive-text":
      return try inlinePredictions()
    case "toggle-keyboard-zoom-shortcuts":
      return try zoomShortcuts()
    case "toggle-sticky-keys":
      return try flag(.universalAccess, "UAStickyKeysIsEnabled", "UAStickyKeysSetEnabled")
    case "toggle-sticky-keys-shortcut":
      return try flag(
        .universalAccess, "UAStickyKeysEnableWithShiftKeyIsEnabled", "UAStickyKeysEnableWithShiftKeySetEnabled")
    case "toggle-mouse-keys-shortcut":
      return try flag(
        .universalAccess, "UAMouseKeysEnableWithOptionKeyIsEnabled", "UAMouseKeysEnableWithOptionKeySetEnabled")
    case "toggle-shake-to-locate":
      return try flag(.universalAccess, "UAFindMyCursorIsEnabled", "UAFindMyCursorSetEnabled")
    case "toggle-spring-loading":
      return try flag(.universalAccess, "UASystemSpringingEnabled", "UASystemSpringingSetEnabled")
    case "toggle-mouse-inertia":
      return try flag(.universalAccess, "UAMouseScrollUsingInertiaEnabled", "UAMouseScrollUsingInertiaSetEnabled")
    case "toggle-trackpad-inertia":
      return try flag(.universalAccess, "UATrackpadScrollUsingInertiaEnabled", "UATrackpadScrollUsingInertiaSetEnabled")
    case "toggle-trackpad-scrolling":
      return try flag(.universalAccess, "UATrackpadScrollEnabled", "UATrackpadScrollSetEnabled")
    case "toggle-edge-drag-tiling":
      return try windowGesture("EnableTilingByEdgeDrag")
    case "toggle-menu-bar-window-fill":
      return try windowGesture("EnableTopTilingByEdgeDrag")
    case "toggle-option-drag-tiling":
      return try windowGesture("EnableTilingOptionAccelerator")
    case "toggle-document-save-prompts":
      return documentPreference("NSCloseAlwaysConfirmsChanges")
    case "toggle-close-windows-on-quit":
      // macOS stores “keep windows”, but Desktop & Dock displays “close windows”.
      return documentPreference("NSQuitAlwaysKeepsWindows", inverted: true)
    default:
      throw SettingError("Unknown macOS setting.")
    }
  }
}

@raycast func toggleSetting(command: String) throws -> Bool {
  try Setting.resolve(command).toggle()
}

@raycast func readSetting(command: String) throws -> Bool {
  try Setting.resolve(command).read()
}
