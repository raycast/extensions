import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  LaunchType,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";

const OPEN_HISTORY_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "h" },
  Windows: { modifiers: ["ctrl"], key: "h" },
};

export default function Command() {
  return (
    <Detail
      markdown={
        "# Similarweb is being retired\n\nLive lookups have ended. Open History to copy any saved snapshots you want to keep before uninstalling."
      }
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
  );
}
