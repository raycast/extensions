import { Action, ActionPanel, Color, Icon, List, Toast, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { loadConfig } from "./config";
import { runMountAll } from "./mount-runner";

export default function Command() {
  const { data: servers = [], isLoading: loading } = usePromise(async () => (await loadConfig()).servers, [], {
    failureToastOptions: { title: "Could not load saved servers" },
  });

  return (
    <List isLoading={loading} searchBarPlaceholder="Pick a server to mount">
      {servers.length === 0 && (
        <List.EmptyView
          title="No servers configured"
          description="Run Setup Network Shares first"
          icon={Icon.HardDrive}
        />
      )}
      {servers.map((s) => (
        <List.Item
          key={s.id}
          title={s.label}
          subtitle={`${s.username}@${s.host}`}
          accessories={[{ text: `${s.shares.length} shares` }]}
          icon={{ source: Icon.HardDrive, tintColor: Color.Red }}
          actions={
            <ActionPanel>
              <Action
                title="Mount Shares"
                icon={Icon.Download}
                onAction={async () => {
                  await showToast({ style: Toast.Style.Animated, title: `Mounting ${s.label}` });
                  await runMountAll([s]);
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
