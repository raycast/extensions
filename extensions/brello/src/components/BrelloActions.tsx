import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { appPath } from "../lib/brello";

/** Opening Brello, where anything that changes the Mac is done (asked first, with Undo), and reading again. */
export function BrelloActions({ openTitle, onReload }: { openTitle: string; onReload?: () => void }) {
  return (
    <ActionPanel.Section>
      <Action.Open
        title={openTitle}
        target={appPath()}
        icon={Icon.AppWindow}
        shortcut={{ modifiers: ["cmd", "shift"], key: "b" }}
      />
      {onReload && (
        <Action
          title="Read Again"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onReload}
        />
      )}
    </ActionPanel.Section>
  );
}
