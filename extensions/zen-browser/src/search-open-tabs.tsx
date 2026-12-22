import { Action, ActionPanel, BrowserExtension, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { switchTab } from "./actions/switch-tab";
import { ZenListEntries } from "./components";

export default function SearchOpenTabs() {
  const [query, setQuery] = useState("");
  const { data, error, isLoading, revalidate } = usePromise(async () => BrowserExtension.getTabs(), [], {
    failureToastOptions: { title: "Could not read tabs from Raycast Companion" },
  });
  const text = query.trim().toLowerCase();
  const matches =
    data?.filter(
      ({ title, url }) => url && (title?.toLowerCase().includes(text) || url.toLowerCase().includes(text)),
    ) ?? [];

  return (
    <List
      filtering={false}
      onSearchTextChange={setQuery}
      isLoading={isLoading}
      searchBarPlaceholder="Search tabs by title or URL"
    >
      {error || !data?.length ? (
        <List.EmptyView
          title={isLoading ? "Loading tabs…" : "No tabs available"}
          description="Install Raycast Companion in Zen, focus a tab, then refresh."
          actions={
            <ActionPanel>
              <Action title="Refresh Tabs" onAction={revalidate} />
              <Action.OpenInBrowser title="Get Raycast Companion" url="https://www.raycast.com/browser-extension" />
            </ActionPanel>
          }
        />
      ) : matches.length === 0 && text ? (
        <ZenListEntries.NewTabEntry searchText={query.trim()} />
      ) : (
        matches.map((tab) => (
          <List.Item
            key={tab.id}
            id={String(tab.id)}
            title={tab.title || tab.url}
            subtitle={tab.title ? tab.url : undefined}
            icon={Icon.Globe}
            accessories={tab.active ? [{ text: "Active" }] : []}
            actions={
              <ActionPanel>
                <Action title="Switch to Tab" icon={Icon.Switch} onAction={() => switchTab(tab)} />
                <Action
                  title="Refresh Tabs"
                  icon={Icon.ArrowClockwise}
                  shortcut={{ modifiers: ["cmd"], key: "r" }}
                  onAction={revalidate}
                />
                <Action.CopyToClipboard title="Copy URL" content={tab.url} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
