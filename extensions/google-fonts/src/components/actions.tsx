import { Action, Clipboard, Icon, type Keyboard } from "@raycast/api";

/** ⌘⇧ on macOS, ⌃⇧ on Windows. */
export const cmdShift = (key: Keyboard.KeyEquivalent): Keyboard.Shortcut => ({
  macOS: { modifiers: ["cmd", "shift"], key },
  Windows: { modifiers: ["ctrl", "shift"], key },
});

export function CopyErrorAction({ message }: { message: string }) {
  return <Action title="Copy Error" icon={Icon.Clipboard} onAction={() => Clipboard.copy(message)} />;
}
