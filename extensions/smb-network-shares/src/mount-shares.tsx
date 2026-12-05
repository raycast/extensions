import { Action, ActionPanel, Color, Icon, List, Toast, showToast } from "@raycast/api";
import { useEffect, useState } from "react";
import { loadConfig } from "./config";
import { runMountAll } from "./mount-runner";
import { SmbServer } from "./types";

export default function Command() {
  const [servers, setServers] = useState<SmbServer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadConfig()
      .then((c) => setServers(c.servers))
      .finally(() => setLoading(false));
  }, []);

  return (
    <List isLoading={loading} searchBarPlaceholder="Pick a server to mount" navigationTitle="Mount Shares">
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
