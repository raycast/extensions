import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import type { Scope } from "../lib/scope";
import { BackupList } from "./BackupList";

/** Actions for the file behind a scope: open it, reveal it, copy its path, restore a backup. */
export function FileActions({ scope, onDidChange }: { scope: Scope; onDidChange?: () => void }) {
  return (
    <ActionPanel.Section title="File">
      {scope.exists && (
        <>
          <Action.Open
            title="Open File"
            icon={Icon.Document}
            target={scope.path}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
          <Action.OpenWith path={scope.path} shortcut={Keyboard.Shortcut.Common.OpenWith} />
          <Action.ShowInFinder path={scope.path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
        </>
      )}
      <Action.CopyToClipboard
        title="Copy File Path"
        content={scope.path}
        shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
      />
      {!scope.readOnly && (
        <Action.Push
          title="Restore Backup…"
          icon={Icon.ArrowCounterClockwise}
          target={<BackupList scope={scope} onDidChange={onDidChange} />}
        />
      )}
    </ActionPanel.Section>
  );
}
