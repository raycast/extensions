import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { appIconPath, getNotifications, relativeTime } from "./lib/sefirah";
import { openSefirah } from "./lib/ui";

export default function Notifications() {
  const { data, isLoading, revalidate } = useCachedPromise(getNotifications, [200]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search phone notifications">
      <List.EmptyView
        icon={Icon.Bell}
        title="No notifications"
        description="Notifications currently on your phone show here."
      />
      {(data ?? []).map((n) => {
        const icon = appIconPath(n.deviceId, n.appPackage);
        return (
          <List.Item
            key={n.key}
            icon={icon ? { source: icon } : Icon.Bell}
            title={n.title || n.appName}
            subtitle={n.text.replace(/\s+/g, " ")}
            keywords={[n.appName, n.text]}
            accessories={[
              ...(n.pinned ? [{ icon: Icon.Pin, tooltip: "Pinned" }] : []),
              { tag: n.appName },
              { text: relativeTime(n.at), tooltip: n.at.toLocaleString() },
            ]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Text" content={n.text} />
                <Action.CopyToClipboard title="Copy Title" content={n.title} />
                <Action title="Open Sefirah" icon={Icon.Mobile} onAction={openSefirah} />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
