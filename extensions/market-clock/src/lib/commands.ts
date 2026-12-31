import { Keyboard, LaunchType, launchCommand, showHUD } from "@raycast/api";

/** The extension's view commands, as named in package.json. */
export type CommandName = "market-clock" | "market-timeline" | "market-holidays";

export async function openCommand(name: CommandName): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    console.error("Failed to launch", name, error);
    await showHUD("Could not open the command. Try again from Raycast.").catch(console.error);
  }
}

/** ⌘ + key on macOS, Ctrl + key on Windows. */
export const cmd = (key: Keyboard.KeyEquivalent): Keyboard.Shortcut => ({
  macOS: { modifiers: ["cmd"], key },
  Windows: { modifiers: ["ctrl"], key },
});
