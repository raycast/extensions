import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { requestConnection } from "./lib";
import { connectionAction } from "./parse";
import { useStatus } from "./status";
import Browser from "./warp-cli";

export default function Status() {
  const { status, rows, icon, loading, refresh } = useStatus(true);
  const action = connectionAction(status);
  return (
    <List isLoading={loading} searchBarPlaceholder="Filter connection details…">
      {["Connection", "Cloudflare trace", "Network", "Tunnel", "Settings"].map((section) => (
        <List.Section key={section} title={section}>
          {rows
            .filter((row) => row.section === section)
            .map(({ label, value }, index) => (
              <List.Item
                key={index}
                title={label}
                subtitle={value}
                keywords={[value]}
                icon={label === "Status" ? icon : undefined}
                actions={
                  <ActionPanel>
                    <Action.CopyToClipboard title="Copy Value" content={value} />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={{ modifiers: ["cmd"], key: "r" }}
                      onAction={refresh}
                    />
                    {action && (
                      <Action
                        title={action === "connect" ? "Connect" : "Disconnect"}
                        icon={Icon.Power}
                        onAction={async () => {
                          await requestConnection(action);
                          await refresh();
                        }}
                      />
                    )}
                    <Action.Push title="Browse WARP CLI" icon={Icon.Terminal} target={<Browser />} />
                    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
