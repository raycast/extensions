import { Keyboard, LaunchType, launchCommand } from "@raycast/api";

/** The extension's view commands, as named in package.json. */
export type CommandName = "market-clock" | "market-timeline" | "market-holidays";

export const openCommand = (name: CommandName) => launchCommand({ name, type: LaunchType.UserInitiated });

/** ⌘ + key on macOS, Ctrl + key on Windows. */
export const cmd = (key: Keyboard.KeyEquivalent): Keyboard.Shortcut => ({
  macOS: { modifiers: ["cmd"], key },
  Windows: { modifiers: ["ctrl"], key },
});
