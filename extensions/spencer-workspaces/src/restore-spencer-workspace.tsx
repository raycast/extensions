import {
  Action,
  ActionPanel,
  Icon,
  List,
  Toast,
  closeMainWindow,
  environment,
  getPreferenceValues,
  showHUD,
  showInFinder,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { useRef } from "react";
import { createShortcutCommands } from "./shortcut-commands.ts";
import { listWorkspaces, restoreWorkspace } from "./spencer.ts";

export default function Command() {
  const {
    data: names = [],
    error,
    isLoading,
    revalidate,
  } = usePromise(listWorkspaces, [], {
    failureToastOptions: { title: "Couldn’t load Spencer workspaces" },
  });
  const restoring = useRef(false);
  const directory =
    getPreferenceValues<Preferences>().shortcutDirectory || join(environment.supportPath, "script-commands");

  async function restore(name: string) {
    if (restoring.current) return;
    restoring.current = true;
    try {
      await closeMainWindow();
      await restoreWorkspace(name);
      await showHUD(`Restore requested for ${name}`);
    } catch (error) {
      await showHUD(error instanceof Error ? error.message : String(error));
    } finally {
      restoring.current = false;
    }
  }

  async function createCommands(names: string[]) {
    try {
      await createShortcutCommands(directory, names);
      await showToast({
        style: Toast.Style.Success,
        title: names.length === 1 ? "Hotkey command created" : "Hotkey commands created",
        message: "Assign hotkeys in Raycast Settings → Script Commands.",
      });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn’t create hotkey commands" });
    }
  }

  const refreshAction = <Action title="Refresh Workspaces" icon={Icon.ArrowClockwise} onAction={revalidate} />;
  const hasWorkspaces = names.length > 0;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Spencer workspaces…">
      <List.EmptyView
        icon={error ? Icon.ExclamationMark : Icon.Window}
        title={
          error
            ? "Couldn’t Load Spencer Workspaces"
            : hasWorkspaces
              ? "No Matching Workspaces"
              : "No Spencer Workspaces Found"
        }
        description={
          error?.message ||
          (hasWorkspaces ? "Try a different search." : "Save a workspace in Spencer, then refresh this list.")
        }
        actions={<ActionPanel>{refreshAction}</ActionPanel>}
      />
      {names.map((name) => (
        <List.Item
          key={name}
          title={name}
          icon={Icon.Window}
          actions={
            <ActionPanel>
              <Action title="Restore Workspace" icon={Icon.Window} onAction={() => restore(name)} />
              <Action title="Create Hotkey Command" icon={Icon.Keyboard} onAction={() => createCommands([name])} />
              <Action title="Create All Hotkey Commands" icon={Icon.Keyboard} onAction={() => createCommands(names)} />
              <Action
                title="Show Hotkey Commands in Finder"
                icon={Icon.Finder}
                onAction={async () => {
                  try {
                    await mkdir(directory, { recursive: true });
                    await showInFinder(directory);
                  } catch (error) {
                    await showFailureToast(error, { title: "Couldn’t show hotkey commands" });
                  }
                }}
              />
              <Action.CopyToClipboard title="Copy Hotkey Commands Folder Path" content={directory} />
              {refreshAction}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
