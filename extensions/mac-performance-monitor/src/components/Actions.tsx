/**
 * Small actions shared by the views and widgets: opening the native app and
 * opening one of the extension's commands
 */

import { Action, ActionPanel, Icon, Keyboard, launchCommand, LaunchType, open } from "@raycast/api";

/** Launches the Mac Performance Monitor app */
export async function openApp(): Promise<void> {
  await open("/Applications/Mac Performance Monitor.app");
}

/** Opens the native Mac Performance Monitor app (Cmd+O) */
export function OpenMonitorAction() {
  return (
    <Action
      title="Open Mac Performance Monitor"
      icon={Icon.AppWindow}
      shortcut={Keyboard.Shortcut.Common.Open}
      onAction={openApp}
    />
  );
}

/** A widget's click action: opens one of the extension's commands (ex. "memory") */
export function openCommandActions(commandName: string, title: string) {
  return (
    <ActionPanel>
      <Action
        title={"Open " + title}
        icon={Icon.AppWindowGrid2x2}
        onAction={() => launchCommand({ name: commandName, type: LaunchType.UserInitiated })}
      />
    </ActionPanel>
  );
}
