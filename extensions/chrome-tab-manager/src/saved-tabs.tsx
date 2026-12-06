import { Action, ActionPanel, Alert, closeMainWindow, confirmAlert, Icon, Keyboard, List, open } from "@raycast/api";
import { getFavicon, showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { openInNewWindow } from "./lib/chrome";
import { getGroups, removeGroup, removeTab, SavedGroup, SavedTab } from "./lib/storage";
import { hostname, matches, plural } from "./lib/text";

function formatDate(time: number) {
  return new Date(time).toLocaleString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function Command() {
  const {
    data: groups = [],
    isLoading,
    error,
    revalidate,
  } = usePromise(getGroups, [], {
    failureToastOptions: { title: "Failed to load saved tabs" },
  });
  const [query, setQuery] = useState("");

  async function run(task: () => Promise<void>, failureTitle: string) {
    try {
      await task();
    } catch (error) {
      await showFailureToast(error, { title: failureTitle });
    } finally {
      revalidate();
    }
  }

  const openTab = (group: SavedGroup, tab: SavedTab) =>
    run(async () => {
      await open(tab.url, "Google Chrome");
      await removeTab(group.id, tab.id);
      await closeMainWindow();
    }, "Failed to open tab");

  const openGroup = (group: SavedGroup, keep: boolean) =>
    run(async () => {
      await openInNewWindow(group.tabs.map((tab) => tab.url));
      if (!keep) await removeGroup(group.id);
      await closeMainWindow();
    }, "Failed to open tabs");

  const deleteTab = (group: SavedGroup, tab: SavedTab) =>
    run(async () => {
      const ok = await confirmAlert({
        title: "Delete this tab?",
        message: tab.title || tab.url,
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      });
      if (ok) await removeTab(group.id, tab.id);
    }, "Failed to delete tab");

  const deleteGroup = (group: SavedGroup) =>
    run(async () => {
      const ok = await confirmAlert({
        title: `Delete ${plural(group.tabs.length, "tab")}?`,
        message: `Saved ${formatDate(group.savedAt)}`,
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      });
      if (ok) await removeGroup(group.id);
    }, "Failed to delete tabs");

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search saved tabs..."
    >
      {!isLoading && error && groups.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Failed to Load Saved Tabs"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Tray}
          title={groups.length === 0 ? "No saved tabs" : "No matching tabs"}
          description={
            groups.length === 0 ? "In Search Chrome Tabs, press ⌘K and choose Save and Close Window." : undefined
          }
        />
      )}
      {groups.map((group) => {
        const visible = group.tabs.filter((tab) => matches(query, tab.title, tab.url));
        if (visible.length === 0) return null;
        return (
          <List.Section key={group.id} title={formatDate(group.savedAt)} subtitle={plural(group.tabs.length, "tab")}>
            {visible.map((tab) => (
              <List.Item
                key={tab.id}
                title={tab.title || tab.url}
                subtitle={hostname(tab.url)}
                icon={getFavicon(tab.url, { fallback: Icon.Globe })}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action title="Open Tab" icon={Icon.Globe} onAction={() => openTab(group, tab)} />
                      <Action
                        title="Open All in New Window"
                        icon={Icon.AppWindow}
                        shortcut={Keyboard.Shortcut.Common.Open}
                        onAction={() => openGroup(group, false)}
                      />
                      <Action
                        title="Open All and Keep Saved"
                        icon={Icon.AppWindowGrid2x2}
                        shortcut={{ modifiers: ["cmd", "opt"], key: "o" }}
                        onAction={() => openGroup(group, true)}
                      />
                      <Action.CopyToClipboard title="Copy URL" content={tab.url} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Delete Tab"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={{ modifiers: ["ctrl"], key: "x" }}
                        onAction={() => deleteTab(group, tab)}
                      />
                      <Action
                        title="Delete All in Group"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                        onAction={() => deleteGroup(group)}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
