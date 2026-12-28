import { ActionPanel, Grid, Icon } from "@raycast/api";
import { ActionOpenCommandPreferences } from "./action-open-command-preferences";
import { ActionSwitchView } from "./action-switch-view";

export function GridEmptyView(props: { title: string; command: boolean; extension: boolean; switchView?: boolean }) {
  const { title, command, extension, switchView } = props;
  return (
    <Grid.EmptyView
      title={title}
      icon={Icon.Globe}
      actions={
        <ActionPanel>
          {switchView && <ActionSwitchView />}
          <ActionOpenCommandPreferences command={command} extension={extension} />
        </ActionPanel>
      }
    />
  );
}
