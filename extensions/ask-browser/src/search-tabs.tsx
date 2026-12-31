import { readFavicons, siteInfo } from "./favicons";
import { Action, ActionPanel, Icon, List, open } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { focusTab, loadTabs } from "./tabs";
import { AskSetupRequired } from "./ask-cli";
import { Setup } from "./setup";

import { readSidebar } from "./appearance";
import { historyPath, searchHistory, Visit } from "./history";

export default function SearchTabs() {
  return <Search initialScope="tabs" />;
}

export function Search({ initialScope, allSpaces = false }: { initialScope: string; allSpaces?: boolean }) {
  const [scope, setScope] = useState(initialScope);
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [searching, setSearching] = useState(false);
  const includeTabs = scope !== "history";
  const includeHistory = scope !== "tabs";
  const [data, setData] = useState<Awaited<ReturnType<typeof loadTabs>>>();
  const [icons, setIcons] = useState(new Map<string, string>());
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);

  const request = useRef(0);

  function refresh() {
    setRevision(value => value + 1);
  }

  async function refreshTabs() {
    const id = ++request.current;
    setLoading(true);
    try {
      const next = await loadTabs(allSpaces);
      if (id !== request.current) return;
      setData(next);
      setError(undefined);
    } catch (cause) {
      if (id !== request.current) return;
      setData(undefined);
      setError(cause instanceof Error ? cause : new Error("Couldn’t read Ask tabs."));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }

  useEffect(() => {
    void readFavicons().then(setIcons);
    if (includeTabs) void refreshTabs();
    return () => { request.current++; };
  }, [includeTabs, revision]);

  useEffect(() => {
    setVisits([]);
    setHistoryError(false);
    setSearching(includeHistory);
    if (!includeHistory) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const results = await searchHistory(historyPath(await readSidebar()), query);
        if (!cancelled) setVisits(results);
      } catch {
        if (!cancelled) setHistoryError(true);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, query ? 160 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [includeHistory, query, revision]);

  if (scope === "tabs" && error instanceof AskSetupRequired) return <Setup setup={error} loading={loading} refresh={refreshTabs} />;

  const reload = <Action title="Refresh Results" icon={Icon.ArrowClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={refresh} />;
  const terms = query.toLowerCase().trim().split(/\s+/);
  const busy = (includeTabs && loading) || (includeHistory && searching);
  const problem = includeHistory && historyError ? "Couldn’t read Ask history. Refresh to retry." : includeTabs ? error?.message : undefined;
  return (
    <List isLoading={busy} navigationTitle={problem || (includeTabs ? allSpaces ? "Search All" : data?.[0]?.name : "Search History")}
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
