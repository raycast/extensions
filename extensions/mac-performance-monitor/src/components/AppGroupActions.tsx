/**
 * The action panel on every app row of the Stats lists: inspect its processes,
 * open the native app, quit or force quit the app
 */

import { Action, ActionPanel, Icon } from "@raycast/api";
import { AppGroup } from "../data/types";
import { forceQuitApp, quitApp } from "../utils/processControl";
import { OpenMonitorAction } from "./Actions";
import { SubprocessList } from "./SubprocessList";

interface AppGroupActionsProps {
  app: AppGroup;
  onRefresh: () => void; // called after a quit, so the list drops the app right away
}

export function AppGroupActions(props: AppGroupActionsProps) {
  const app = props.app;

  async function handleQuit() {
    await quitApp(app);
    props.onRefresh();
  }

  async function handleForceQuit() {
    await forceQuitApp(app);
    props.onRefresh();
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Push title="Inspect Processes" icon={Icon.List} target={<SubprocessList appName={app.appName} />} />
        <OpenMonitorAction />
      </ActionPanel.Section>
      <ActionPanel.Section title={app.appName}>
        <Action
          title="Quit App"
          icon={Icon.XMarkCircle}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["ctrl"], key: "q" }}
          onAction={handleQuit}
        />
        <Action
          title="Force Quit App"
          icon={Icon.ExclamationMark}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["ctrl", "shift"], key: "q" }}
          onAction={handleForceQuit}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
