import { Action, ActionPanel, Clipboard, Icon, type Keyboard, openExtensionPreferences } from "@raycast/api";

/** ⌘⇧ on macOS, ⌃⇧ on Windows. */
export const cmdShift = (key: Keyboard.KeyEquivalent): Keyboard.Shortcut => ({
  macOS: { modifiers: ["cmd", "shift"], key },
  Windows: { modifiers: ["ctrl", "shift"], key },
});

export function CopyErrorAction({ message }: { message: string }) {
  return <Action title="Copy Error" icon={Icon.Clipboard} onAction={() => Clipboard.copy(message)} />;
}

/** The way out of a catalog that couldn't load, on every screen that needs one. */
export function CatalogErrorActions({ error, retry }: { error: string; retry: () => void }) {
  return (
    <ActionPanel>
      <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
      <CopyErrorAction message={error} />
      <Action title="Add a Google Fonts API Key" icon={Icon.Key} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}
