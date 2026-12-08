import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchType,
  List,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";

const OPEN_HISTORY_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "h" },
  Windows: { modifiers: ["ctrl"], key: "h" },
};

export default function Command() {
  return (
    <List>
      <List.EmptyView
        icon={Icon.ExclamationMark}
        title="Similarweb Is Being Retired"
        description="Live lookups have ended. Open History to copy any saved snapshots you want to keep before uninstalling."
        actions={
          <ActionPanel>
            <Action
              title="Open History"
              icon={Icon.Clock}
              shortcut={OPEN_HISTORY_SHORTCUT}
              onAction={() => launchCommand({ name: "history", type: LaunchType.UserInitiated })}
            />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}
