import { Action, ActionPanel, Icon, openExtensionPreferences, LaunchType, launchCommand, Keyboard } from "@raycast/api";
import { desktopAction, type useClocks } from "./shared";
export function actions(clock: ReturnType<typeof useClocks>) {
  return (
    <ActionPanel>
      <Action
        title={clock.ends ? "Show Time Left" : "Show End Times"}
        icon={clock.ends ? Icon.Stopwatch : Icon.Calendar}
        onAction={clock.switchMode}
      />
      <Action
        title="View All Reset Times"
        icon={Icon.Clock}
        onAction={() => launchCommand({ name: "reset-times", type: LaunchType.UserInitiated })}
      />
      <Action
        title="Refresh Usage"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={clock.manualRefresh}
      />
      <Action title="Configure Subscriptions and Time" icon={Icon.Gear} onAction={openExtensionPreferences} />
      {desktopAction()}
    </ActionPanel>
  );
}
