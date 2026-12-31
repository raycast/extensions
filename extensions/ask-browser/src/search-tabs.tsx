import { readFavicons, siteInfo } from "./favicons";
import { Action, ActionPanel, Icon, List, open } from "@raycast/api";
import { useRef, useState } from "react";
import { setTimeout as delay } from "node:timers/promises";
import { usePromise } from "@raycast/utils";
import { focusTab, loadTabs } from "./tabs";
import { AskSetupRequired } from "./ask-cli";
import { Setup } from "./setup";

import { readSidebar } from "./appearance";
import { historyPath, searchHistory } from "./history";

export default function SearchTabs() {
  return <Search initialScope="tabs" />;
}

export function Search({ initialScope, allSpaces = false }: { initialScope: string; allSpaces?: boolean }) {
  const [scope, setScope] = useState(initialScope);
  const [query, setQuery] = useState("");
  const includeTabs = scope !== "history";
  const includeHistory = scope !== "tabs";
  const { data: result, error, isLoading: loading, revalidate: refreshTabs } = usePromise(loadTabs, [allSpaces], {
    execute: includeTabs,
    onError() { /* Setup and read errors are shown inline. */ },
  });
  const data = error ? undefined : result;
  const { data: icons = new Map<string, string>(), revalidate: refreshIcons } = usePromise(readFavicons);

  const abortable = useRef<AbortController | null>(null);
  const history = usePromise(async (text: string) => {
    const signal = abortable.current?.signal;
    if (text) await delay(160, undefined, { signal });
    return searchHistory(historyPath(await readSidebar()), text, { signal });
  }, [query], {
    execute: includeHistory,
    abortable,
    onError() { /* History may be unavailable while tabs are still usable. */ },
  });
  const visits = history.error || history.isLoading ? [] : history.data ?? [];

  function refresh() {
    void refreshIcons();
    if (includeTabs) void refreshTabs();
    if (includeHistory) void history.revalidate();
  }

  if (scope === "tabs" && error instanceof AskSetupRequired) return <Setup setup={error} loading={loading} refresh={refreshTabs} />;

  const reload = <Action title="Refresh Results" icon={Icon.ArrowClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={refresh} />;
  const terms = query.toLowerCase().trim().split(/\s+/);
  const busy = (includeTabs && loading) || (includeHistory && history.isLoading);
  const problem = includeHistory && history.error ? "Couldn’t read Ask history. Refresh to retry." : includeTabs ? error?.message : undefined;
  return (
    <List isLoading={busy}
      filtering={!includeHistory} onSearchTextChange={setQuery}
      searchBarPlaceholder={includeTabs ? allSpaces ? "Search tabs and history by title or URL, or find tabs by space or group…" : "Search titles, URLs, or groups…" : "Search history by title or URL…"}
      searchBarAccessory={
        <List.Dropdown tooltip="Search In" value={scope} onChange={setScope}>
          <List.Dropdown.Item title="Tabs" value="tabs" />
          <List.Dropdown.Item title="History" value="history" />
          <List.Dropdown.Item title="Tabs and History" value="both" />
        </List.Dropdown>
      }>
      {!busy && <List.EmptyView title={problem || "No Matching Results"} actions={<ActionPanel>{reload}</ActionPanel>} />}
      {includeTabs && data?.flatMap(space => space.sections.map(([id, section]) => (
        <List.Section key={space.space + ":" + id} title={allSpaces ? space.name + " › " + section.title : section.title}>
          {section.tabs.map((tab) => {
            if (includeHistory) {
              const text = [tab.title, tab.url, section.title, allSpaces ? space.name : ""].join(" ").toLowerCase();
              if (!terms.every(term => text.includes(term))) return null;
            }
            const { icon } = siteInfo(tab.url, icons);
            const accessories: List.Item.Accessory[] = [];
            if (tab.pin) accessories.push({ icon: Icon.Pin, tooltip: "Pinned" });
            if (space === data?.[0] && tab.id === space.active) accessories.push({ tag: "Current" });
            if (section.color) {
              accessories.push({ icon: { source: Icon.CircleFilled, tintColor: section.color }, tooltip: section.title });
            }
            return (
              <List.Item
                key={space.space + ":" + (tab.liveId ?? tab.id)}
                title={tab.title || tab.url || "New Tab"}
                keywords={[allSpaces ? space.name : "", section.title, tab.url || ""]}
                icon={icon ? { source: icon, fallback: Icon.Globe } : Icon.Globe}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <Action title="Focus Tab" icon={Icon.AppWindow} onAction={() => focusTab(tab)} />
                    {tab.url && <Action.CopyToClipboard title="Copy URL" shortcut={{ modifiers: ["cmd"], key: "c" }} content={tab.url} />}
                    {tab.title && <Action.CopyToClipboard title="Copy Title" content={tab.title} />}
                    {reload}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )))}
      {includeHistory && (
        <List.Section title="History">
          {visits.map(({ title, url, visited }) => {
            const { icon, host } = siteInfo(url, icons);
            return (
              <List.Item key={url} title={title || url} subtitle={host} keywords={[url]}
                icon={icon ? { source: icon, fallback: Icon.Globe } : Icon.Clock}
                accessories={[{ date: new Date(visited) }]}
                actions={
                  <ActionPanel>
                    <Action title="Open in Ask" icon={Icon.Globe} onAction={() => open(url, "dev.ask.browser")} />
                    <Action.CopyToClipboard title="Copy URL" shortcut={{ modifiers: ["cmd"], key: "c" }} content={url} />
                    {reload}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
