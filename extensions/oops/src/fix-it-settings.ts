import { openExtensionPreferences, showHUD } from '@raycast/api'

// Raycast does not let an extension assign hotkeys, so open the settings page where the Hotkey fields are.
export default async function Command() {
  // HUD first: it closes Raycast's main window, so the settings window opened next stays in front.
  await showHUD('Click the Hotkey field next to “Fix It” and press a shortcut, e.g. ⌥⇧Space')
  await openExtensionPreferences()
}
