import { Action, ActionPanel, Color, Icon, Keyboard, List, closeMainWindow, showHUD } from "@raycast/api";
import { getFavicon, useCachedPromise, useFrecencySorting, usePromise } from "@raycast/utils";
import { useState } from "react";
import { getBrowserName } from "./actions/browser";
import { closeTabsFromSite } from "./actions/flows";
import { formatAge, readTabSessionInfo } from "./actions/session";
import { formatMarkdownLink, formatMarkdownList } from "./actions/tab-actions";
import { listBookmarks } from "./actions/bookmarks";
import { searchHistory } from "./actions/history";
import { ChromeTab, closeChromeTabs, focusChromeTab, listChromeTabs, openOrFocusUrl } from "./actions/tabs";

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

export default function SearchTabs() {
  const browser = getBrowserName();
  const { data: liveTabs = [], isLoading, mutate } = useCachedPromise(listChromeTabs);
  const { data: tabInfo } = usePromise(readTabSessionInfo);
  const { data: tabs, visitItem } = useFrecencySorting(liveTabs, { key: (tab) => tab.url });
  const [searchText, setSearchText] = useState("");
  const query = searchText.trim();
  const { data: allBookmarks = [], isLoading: loadingBookmarks } = useCachedPromise(listBookmarks);
  const { data: historyEntries = [], isLoading: loadingHistory } = useCachedPromise(searchHistory, [query], {
    execute: query.length > 1,
    keepPreviousData: true,
  });
  const bookmarks = query ? allBookmarks.filter((b) => matchesAll(query, b.title, b.url, b.folder)).slice(0, 30) : [];
  const known = new Set([...tabs.map((t) => t.url), ...bookmarks.map((b) => b.url)]);
  const history = query ? historyEntries.filter((entry) => !known.has(entry.url)) : [];
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const keyOf = (tab: ChromeTab) => `${tab.windowId}-${tab.id}`;

  function toggle(tab: ChromeTab) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(keyOf(tab))) next.add(keyOf(tab));
      return next;
    });
  }

  async function open(tab: ChromeTab) {
    await closeMainWindow({ clearRootSearch: true });
    try {
      await visitItem(tab);
      await focusChromeTab(tab);
    } catch (error) {
      await showHUD(`❌ ${error instanceof Error ? error.message : "Could not switch to tab"}`);
    }
  }

  async function openUrl(url: string) {
    await closeMainWindow({ clearRootSearch: true });
    try {
      await openOrFocusUrl(url);
    } catch (error) {
      await showHUD(`❌ ${error instanceof Error ? error.message : "Could not open URL"}`);
    }
  }

  function urlItem(key: string, title: string, subtitle: string, url: string) {
    return (
      <List.Item
        key={key}
        title={title || url}
        subtitle={subtitle}
        keywords={[url]}
        icon={/^https?:\/\//i.test(url) ? getFavicon(url, { fallback: Icon.Globe }) : Icon.Globe}
        actions={
          <ActionPanel>
            <Action title="Open or Switch to Tab" icon={Icon.ArrowRight} onAction={() => openUrl(url)} />
            <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
            <Action.CopyToClipboard
              title="Copy URL as Markdown"
              content={formatMarkdownLink(title, url)}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel>
        }
      />
    );
  }

  async function close(tab: ChromeTab) {
    // With a selection, close every selected tab; otherwise just the highlighted one.
    const targets = selected.size > 0 ? tabs.filter((item) => selected.has(keyOf(item))) : [tab];
    try {
      await mutate(closeChromeTabs(targets), {
        optimisticUpdate(current = []) {
          const closing = new Set(targets.map(keyOf));
          return current.filter((item) => !closing.has(keyOf(item)));
        },
      });
      setSelected(new Set());
    } catch (error) {
      await showHUD(`❌ ${error instanceof Error ? error.message : "Could not close tab"}`);
    }
  }

  return (
    <List
      isLoading={isLoading || loadingBookmarks || loadingHistory}
      filtering={{ keepSectionOrder: true }}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={`Search tabs, bookmarks and history (${browser})`}
    >
      <List.EmptyView title="No results" icon={Icon.Globe} />
      <List.Section title="Tabs">
        {tabs.map((tab) => (
          <List.Item
            key={`${tab.windowId}-${tab.id}`}
            title={tab.title || tab.url}
            subtitle={hostnameOf(tab.url)}
            keywords={[tab.url]}
            icon={/^https?:\/\//i.test(tab.url) ? getFavicon(tab.url, { fallback: Icon.Globe }) : Icon.Globe}
            accessories={[
              ...(!tab.isVisible && tabInfo?.get(tab.id)?.lastActive
                ? [{ text: formatAge(Date.now() - (tabInfo.get(tab.id)?.lastActive?.getTime() ?? Date.now())) }]
                : []),
              ...(tab.isActive ? [{ tag: { value: "Active", color: Color.Green } }] : []),
              ...(selected.has(keyOf(tab)) ? [{ icon: { source: Icon.CheckCircle, tintColor: Color.Blue } }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action title="Switch to Tab" icon={Icon.ArrowRight} onAction={() => open(tab)} />
                <Action
                  title={selected.has(keyOf(tab)) ? "Deselect Tab" : "Select Tab"}
                  icon={selected.has(keyOf(tab)) ? Icon.Circle : Icon.CheckCircle}
                  shortcut={{ modifiers: ["opt"], key: "return" }}
                  onAction={() => toggle(tab)}
                />
                <Action
                  title={selected.size > 0 ? `Close ${selected.size} Selected Tabs` : "Close Tab"}
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => close(tab)}
                />
                <Action.CopyToClipboard title="Copy URL" content={tab.url} shortcut={Keyboard.Shortcut.Common.Copy} />
                <Action.CopyToClipboard
                  title={selected.size > 0 ? `Copy ${selected.size} Selected Tabs as Markdown` : "Copy URL as Markdown"}
                  content={
                    selected.size > 0
                      ? formatMarkdownList(tabs.filter((item) => selected.has(keyOf(item))))
                      : formatMarkdownLink(tab.title, tab.url)
                  }
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                {hostnameOf(tab.url) && (
                  <Action
                    title={`Close All Tabs from ${hostnameOf(tab.url)}`}
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                    onAction={async () => {
                      try {
                        const message = await closeTabsFromSite(hostnameOf(tab.url));
                        if (message) await showHUD(message);
                        await mutate();
                      } catch (error) {
                        await showHUD(`❌ ${error instanceof Error ? error.message : "Could not close tabs"}`);
                      }
                    }}
                  />
                )}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {bookmarks.length > 0 && (
        <List.Section title="Bookmarks">{bookmarks.map((b) => urlItem(b.id, b.title, b.folder, b.url))}</List.Section>
      )}
      {history.length > 0 && (
        <List.Section title="History">
          {history.map((entry) => urlItem(entry.id, entry.title, hostnameOf(entry.url), entry.url))}
        </List.Section>
      )}
    </List>
  );
}
