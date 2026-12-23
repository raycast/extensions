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
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { useEffect, useRef, useState } from "react";
import { createShortcutCommands, listWorkspaces, restoreWorkspace } from "./spencer.ts";

const helperPath = join(environment.assetsPath, "spencer.sh");

type WorkspaceState = { names?: string[]; error?: string };

export default function Command() {
  const [workspaces, setWorkspaces] = useState<WorkspaceState>({});
  const [reload, setReload] = useState(0);
  const restoring = useRef(false);
  const directory =
    getPreferenceValues<{ shortcutDirectory?: string }>().shortcutDirectory ||
    join(environment.supportPath, "script-commands");

  useEffect(() => {
    let active = true;
    listWorkspaces(helperPath).then(
      (names) => {
        if (active) setWorkspaces({ names });
      },
      (error: Error) => {
        if (active) setWorkspaces({ error: error.message });
      },
    );
    return () => {
      active = false;
    };
  }, [reload]);

  function refresh() {
    setWorkspaces({});
    setReload((value) => value + 1);
  }

  async function restore(name: string) {
    if (restoring.current) return;
    restoring.current = true;
    try {
      await closeMainWindow();
      await restoreWorkspace(helperPath, name);
      await showHUD(`Restore requested for ${name}`);
    } catch (error) {
      await showHUD(error instanceof Error ? error.message : String(error));
    } finally {
      restoring.current = false;
    }
  }

  async function createCommands(names: string[]) {
    try {
      await createShortcutCommands(helperPath, directory, names);
      await showToast({
        style: Toast.Style.Success,
        title: names.length === 1 ? "Hotkey command created" : "Hotkey commands created",
        message: "Assign hotkeys in Raycast Settings → Script Commands.",
      });
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Couldn’t create hotkey commands", message: String(error) });
    }
  }

  const names = workspaces.names ?? [];
  const refreshAction = <Action title="Refresh Workspaces" icon={Icon.ArrowClockwise} onAction={refresh} />;

  return (
    <List isLoading={!workspaces.names && !workspaces.error} searchBarPlaceholder="Search Spencer workspaces…">
      <List.EmptyView
        icon={workspaces.error ? Icon.ExclamationMark : Icon.Window}
        title={workspaces.error ? "Couldn’t Load Spencer Workspaces" : "No Spencer Workspaces Found"}
        description={workspaces.error || "Save a workspace in Spencer, then refresh this list."}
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
                  await mkdir(directory, { recursive: true });
                  await showInFinder(directory);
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
