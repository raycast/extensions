import { Action, ActionPanel, Icon, List, closeMainWindow, showHUD } from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { listBookmarks } from "./actions/bookmarks";
import { getBrowserName } from "./actions/browser";
import { searchHistory } from "./actions/history";
import { splitViewWith } from "./actions/tab-actions";
import { listChromeTabs } from "./actions/tabs";

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function matchesAll(query: string, ...fields: string[]) {
  const haystack = fields.join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

async function split(target: string) {
  await closeMainWindow({ clearRootSearch: true });
  try {
    await splitViewWith(target);
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Could not open split view"}`);
  }
}

/** Pick what goes into the second pane: an open tab, a bookmark, a history entry, a URL, or a search. */
export default function SplitViewWith() {
  const browser = getBrowserName();
  const [searchText, setSearchText] = useState("");
  const query = searchText.trim();

  const { data: tabs = [], isLoading: loadingTabs } = useCachedPromise(listChromeTabs);
  const { data: allBookmarks = [], isLoading: loadingBookmarks } = useCachedPromise(listBookmarks);
  const { data: historyEntries = [], isLoading: loadingHistory } = useCachedPromise(searchHistory, [query], {
    execute: query.length > 1,
    keepPreviousData: true,
  });

  const openTabs = tabs.filter((tab) => !tab.isActive && (!query || matchesAll(query, tab.title, tab.url)));
  const bookmarks = query ? allBookmarks.filter((b) => matchesAll(query, b.title, b.url, b.folder)).slice(0, 30) : [];
  const known = new Set([...tabs.map((t) => t.url), ...bookmarks.map((b) => b.url)]);
  const history = query ? historyEntries.filter((entry) => !known.has(entry.url)) : [];

  function item(key: string, title: string, subtitle: string, url: string) {
    return (
      <List.Item
        key={key}
        title={title}
        subtitle={subtitle}
        icon={/^https?:\/\//i.test(url) ? getFavicon(url, { fallback: Icon.Globe }) : Icon.Globe}
        actions={
          <ActionPanel>
            <Action title="Open in Split View" icon={Icon.AppWindowSidebarRight} onAction={() => split(url)} />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={loadingTabs || loadingBookmarks || loadingHistory}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={`Split the current tab with… tab, bookmark, history, URL (${browser})`}
    >
      {query && (
        <List.Section title="Search or URL">
          <List.Item
            title={`Open "${query}"`}
            subtitle="URL or Google search"
            icon={Icon.MagnifyingGlass}
            actions={
              <ActionPanel>
                <Action title="Open in Split View" icon={Icon.AppWindowSidebarRight} onAction={() => split(query)} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {openTabs.length > 0 && (
        <List.Section title="Open Tabs">
          {openTabs.map((tab) => item(`${tab.windowId}-${tab.id}`, tab.title || tab.url, hostnameOf(tab.url), tab.url))}
        </List.Section>
      )}
      {bookmarks.length > 0 && (
        <List.Section title="Bookmarks">{bookmarks.map((b) => item(b.id, b.title, b.folder, b.url))}</List.Section>
      )}
      {history.length > 0 && (
        <List.Section title="History">
          {history.map((entry) => item(entry.id, entry.title, hostnameOf(entry.url), entry.url))}
        </List.Section>
      )}
    </List>
  );
}
