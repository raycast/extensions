import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Image,
  List,
  closeMainWindow,
  confirmAlert,
  showHUD,
  Keyboard,
} from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { closeTabsFromSite, copyWindowTabsAsMarkdown, mergeWindows } from "./actions/flows";
import CloseOldTabs from "./close-old-tabs";
import GroupTabsWithAI from "./group-tabs-with-ai";
import RestoreClosedTabs from "./restore-closed-tabs";
import SearchTabs from "./search-tabs";
import SplitViewWith from "./split-view-with";
import { getBrowserName } from "./actions/browser";
import { bookmarkAllTabs, bookmarkThisTab, openBookmarkManager } from "./actions/bookmark-actions";
import { Bookmark, listBookmarks } from "./actions/bookmarks";
import { HistoryEntry, searchHistory } from "./actions/history";
import {
  ChromeTab,
  closeChromeTabs,
  focusChromeTab,
  listChromeTabs,
  openOrFocusUrl,
  openUrlInChrome,
  removeDuplicateTabs,
} from "./actions/tabs";
import {
  closeOtherTabs,
  closeTabsToTheRight,
  copyTabUrl,
  copyTabUrlAsMarkdown,
  duplicateTab,
  formatMarkdownLink,
  moveTabToNewWindow,
  muteOrUnmuteSite,
  newIncognitoWindow,
  newWindow,
  openTabAsAppWindow,
  openUrlAsAppWindow,
  pinOrUnpinTab,
  reopenClosedTab,
  toggleVerticalTabsSidebar,
} from "./actions/tab-actions";

interface ChromeAction {
  id: string;
  title: string;
  subtitle: string;
  icon: Image.ImageLike;
  keywords: string[];
  /** Ask before running, for actions that close tabs. */
  confirm?: string;
  /** Returns the message to show once done. */
  run: () => Promise<string | void>;
  /** Pushes this view instead of running directly. */
  opens?: "split" | "tabs" | "old" | "restore" | "group";
}

const SECTIONS: { title: string; actions: ChromeAction[] }[] = [
  {
    title: "Tab",
    actions: [
      {
        id: "split-view-with",
        title: "Split View With…",
        subtitle: "Pick the second page from tabs, bookmarks or history",
        icon: Icon.AppWindowSidebarRight,
        keywords: ["split", "side by side", "pane", "tab", "bookmark", "history", "url"],
        run: async () => {},
        opens: "split",
      },
      {
        id: "search-tabs",
        title: "Search",
        subtitle: "Tabs, bookmarks and history (⌥↵ selects tabs)",
        icon: Icon.AppWindowList,
        keywords: ["search", "find", "tabs", "switch", "close", "select", "bookmarks", "history"],
        run: async () => {},
        opens: "tabs",
      },
      {
        id: "close-old-tabs",
        title: "Close Old Tabs",
        subtitle: "Review tabs unused for 1, 3, 5 or 7 days (pinned are kept)",
        icon: Icon.Clock,
        keywords: ["old", "stale", "unused", "inactive", "days", "clean", "close", "tabs"],
        run: async () => {},
        opens: "old",
      },
      {
        id: "group-ai",
        title: "Group Tabs with AI",
        subtitle: "Cluster open tabs by topic (Raycast AI)",
        icon: Icon.Stars,
        keywords: ["group", "sort", "organize", "ai", "cluster", "topic", "categorize"],
        run: async () => {},
        opens: "group",
      },
      {
        id: "restore-closed",
        title: "Restore Closed Tabs",
        subtitle: "Reopen tabs closed here, or a whole batch",
        icon: Icon.ArrowCounterClockwise,
        keywords: ["restore", "reopen", "undo", "closed", "recent", "recover"],
        run: async () => {},
        opens: "restore",
      },
      {
        id: "copy-tabs-markdown",
        title: "Copy Tabs as Markdown",
        subtitle: "Every tab of this window as a list of links",
        icon: Icon.CopyClipboard,
        keywords: ["copy", "markdown", "links", "tabs", "list", "window"],
        run: copyWindowTabsAsMarkdown,
      },
      {
        id: "close-site-tabs",
        title: "Close Tabs from This Site",
        subtitle: "Close every unpinned tab on the current site",
        icon: Icon.XMarkCircle,
        keywords: ["close", "site", "domain", "host", "all", "tabs"],
        run: async () => closeTabsFromSite(),
      },
      {
        id: "merge-windows",
        title: "Merge Windows",
        subtitle: "Gather tabs from extra windows into one per profile",
        icon: Icon.Window,
        keywords: ["merge", "windows", "combine", "gather", "consolidate"],
        run: async () => mergeWindows(),
      },
      {
        id: "remove-duplicates",
        title: "Remove Duplicate Tabs",
        subtitle: "Close tabs with the same URL, keeping one of each",
        icon: Icon.Trash,
        keywords: ["duplicate", "duplicates", "dedupe", "same", "clean", "close"],
        run: async () => {
          const count = await removeDuplicateTabs();
          return count === 0 ? "No duplicate tabs" : `Closed ${count} duplicate tab${count === 1 ? "" : "s"}`;
        },
      },
      {
        id: "pin",
        title: "Pin or Unpin Tab",
        subtitle: "Toggle whether the current tab is pinned",
        icon: Icon.Pin,
        keywords: ["pin", "unpin", "favorite"],
        run: pinOrUnpinTab,
      },
      {
        id: "toggle-sidebar",
        title: "Toggle Vertical Tabs Sidebar",
        subtitle: "Collapse or expand the vertical tabs sidebar",
        icon: Icon.Sidebar,
        keywords: ["sidebar", "vertical", "collapse", "expand", "toggle", "hide", "show"],
        run: toggleVerticalTabsSidebar,
      },
      {
        id: "mute",
        title: "Mute or Unmute Site",
        subtitle: "Toggle audio for the current tab's site",
        icon: Icon.SpeakerOff,
        keywords: ["mute", "unmute", "audio", "sound", "silence"],
        run: muteOrUnmuteSite,
      },
      {
        id: "duplicate",
        title: "Duplicate Tab",
        subtitle: "Open a copy of the current tab next to it",
        icon: Icon.Duplicate,
        keywords: ["duplicate", "clone", "copy tab"],
        run: duplicateTab,
      },
      {
        id: "move-to-window",
        title: "Move Tab to New Window",
        subtitle: "Pull the current tab out into its own window",
        icon: Icon.AppWindow,
        keywords: ["move", "detach", "window", "separate"],
        run: moveTabToNewWindow,
      },
      {
        id: "reopen",
        title: "Reopen Closed Tab",
        subtitle: "Bring back the most recently closed tab",
        icon: Icon.ArrowClockwise,
        keywords: ["reopen", "restore", "undo close", "closed"],
        run: reopenClosedTab,
      },
      {
        id: "app-window",
        title: "Open Current Tab as App Window",
        subtitle: "Open the page in a minimal window without tabs or address bar",
        icon: Icon.Window,
        keywords: ["app", "popup", "little arc", "minimal", "standalone"],
        run: openTabAsAppWindow,
      },
    ],
  },
  {
    title: "Bookmarks",
    actions: [
      {
        id: "bookmark-tab",
        title: "Bookmark This Tab",
        subtitle: "Add the current tab to your bookmarks",
        icon: Icon.Bookmark,
        keywords: ["bookmark", "save", "favorite", "star"],
        run: bookmarkThisTab,
      },
      {
        id: "bookmark-all-tabs",
        title: "Bookmark All Tabs",
        subtitle: "Save every tab in this window into a bookmarks folder",
        icon: Icon.Bookmark,
        keywords: ["bookmark", "save", "all", "tabs", "folder"],
        run: bookmarkAllTabs,
      },
      {
        id: "bookmark-manager",
        title: "Open Bookmark Manager",
        subtitle: "Browse, edit and organize your bookmarks",
        icon: Icon.Folder,
        keywords: ["bookmark", "manager", "organize", "edit"],
        run: openBookmarkManager,
      },
    ],
  },
  {
    title: "Copy",
    actions: [
      {
        id: "copy-url",
        title: "Copy Current Tab URL",
        subtitle: "Copy the address of the current tab",
        icon: Icon.Link,
        keywords: ["copy", "url", "link", "address"],
        run: copyTabUrl,
      },
      {
        id: "copy-markdown",
        title: "Copy Current Tab URL as Markdown",
        subtitle: "Copy [title](url) for the current tab",
        icon: Icon.Text,
        keywords: ["copy", "markdown", "link", "title", "url"],
        run: copyTabUrlAsMarkdown,
      },
    ],
  },
  {
    title: "Window",
    actions: [
      {
        id: "new-window",
        title: "New Window",
        subtitle: "Open a new Google Chrome window",
        icon: Icon.Plus,
        keywords: ["new", "window"],
        run: newWindow,
      },
      {
        id: "new-incognito",
        title: "New Incognito Window",
        subtitle: "Open a new private window",
        icon: Icon.EyeDisabled,
        keywords: ["incognito", "private", "window"],
        run: newIncognitoWindow,
      },
    ],
  },
  {
    title: "Close",
    actions: [
      {
        id: "close-others",
        title: "Close Other Tabs",
        subtitle: "Close every tab except the current one",
        icon: { source: Icon.XMarkCircle, tintColor: Color.Red },
        keywords: ["close", "others", "clear", "tabs"],
        confirm: "This closes every other tab in the window.",
        run: closeOtherTabs,
      },
      {
        id: "close-right",
        title: "Close Tabs to the Right",
        subtitle: "Close the tabs after the current one",
        icon: { source: Icon.XMarkCircle, tintColor: Color.Red },
        keywords: ["close", "right", "below", "after", "tabs"],
        confirm: "This closes all tabs after the current one.",
        run: closeTabsToTheRight,
      },
    ],
  },
];

async function execute(action: ChromeAction) {
  if (action.confirm) {
    const confirmed = await confirmAlert({
      title: `${action.title}?`,
      message: action.confirm,
      primaryAction: { title: action.title, style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
  }

  await closeMainWindow({ clearRootSearch: true });
  try {
    const message = await action.run();
    if (message) {
      await showHUD(message);
    }
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : `Failed to ${action.title.toLowerCase()}`}`);
  }
}

function faviconFor(url: string): Image.ImageLike {
  return /^https?:\/\//i.test(url) ? getFavicon(url, { fallback: Icon.Globe }) : Icon.Globe;
}

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

async function switchToTab(tab: ChromeTab) {
  await closeMainWindow({ clearRootSearch: true });
  try {
    await focusChromeTab(tab);
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Could not switch to tab"}`);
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

async function openInBrowser(url: string) {
  await closeMainWindow({ clearRootSearch: true });
  try {
    await openOrFocusUrl(url);
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Could not open URL"}`);
  }
}

function UrlItem({
  title,
  subtitle,
  url,
  keywords = [],
  accessories,
}: {
  title: string;
  subtitle: string;
  url: string;
  keywords?: string[];
  accessories?: List.Item.Accessory[];
}) {
  return (
    <List.Item
      title={title}
      subtitle={subtitle}
      icon={faviconFor(url)}
      keywords={[url, ...keywords]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action title={`Open in ${getBrowserName()}`} icon={Icon.ArrowRight} onAction={() => openInBrowser(url)} />
          <Action.CopyToClipboard title="Copy URL" content={url} shortcut={{ modifiers: ["cmd"], key: "c" }} />
          <Action.CopyToClipboard
            title="Copy URL as Markdown"
            content={formatMarkdownLink(title, url)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action
            title="Open as App Window"
            icon={Icon.Window}
            shortcut={Keyboard.Shortcut.Common.OpenWith}
            onAction={async () => {
              await closeMainWindow({ clearRootSearch: true });
              await openUrlAsAppWindow(url);
            }}
          />
        </ActionPanel>
      }
    />
  );
}

function looksLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  return /^https?:\/\//i.test(trimmed) || (/^[^\s]+\.[^\s]{2,}$/.test(trimmed) && !trimmed.includes(" "));
}

async function openFallbackInChrome(query: string) {
  await closeMainWindow({ clearRootSearch: true });
  try {
    await openUrlInChrome(query);
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Could not open in Chrome"}`);
  }
}

export default function Command() {
  const browser = getBrowserName();
  const [searchText, setSearchText] = useState("");
  const { data: tabs = [], isLoading, mutate } = useCachedPromise(listChromeTabs);
  const trimmedSearch = searchText.trim();
  const showTabs = trimmedSearch.length > 0;
  const { data: allBookmarks = [], isLoading: isLoadingBookmarks } = useCachedPromise(listBookmarks);
  const { data: historyEntries = [], isLoading: isLoadingHistory } = useCachedPromise(searchHistory, [trimmedSearch], {
    execute: trimmedSearch.length > 1,
    keepPreviousData: true,
  });
  const bookmarks: Bookmark[] = showTabs
    ? allBookmarks
        .filter((bookmark) => matchesAll(trimmedSearch, bookmark.title, bookmark.url, bookmark.folder))
        .slice(0, 30)
    : [];
  const knownUrls = new Set([...tabs.map((tab) => tab.url), ...bookmarks.map((bookmark) => bookmark.url)]);
  const history: HistoryEntry[] = showTabs ? historyEntries.filter((entry) => !knownUrls.has(entry.url)) : [];
  const activeTab = tabs.find((tab) => tab.isActive);
  const activeContext = activeTab ? hostnameOf(activeTab.url) || activeTab.title : undefined;

  async function handleCloseTab(tab: ChromeTab) {
    try {
      await mutate(closeChromeTabs([tab]), {
        optimisticUpdate(current = []) {
          return current.filter((item) => !(item.windowId === tab.windowId && item.id === tab.id));
        },
      });
    } catch (error) {
      await showHUD(`❌ ${error instanceof Error ? error.message : "Could not close tab"}`);
    }
  }

  return (
    <List
      isLoading={isLoading || isLoadingBookmarks || isLoadingHistory}
      filtering={{ keepSectionOrder: true }}
      searchBarPlaceholder={`Search actions, tabs, bookmarks and history (${browser})`}
      onSearchTextChange={setSearchText}
    >
      {trimmedSearch.length > 0 && (
        <List.EmptyView
          icon={looksLikeUrl(trimmedSearch) ? Icon.Globe : Icon.MagnifyingGlass}
          title={
            looksLikeUrl(trimmedSearch)
              ? `Open "${trimmedSearch}" in ${browser}`
              : `Search Google for "${trimmedSearch}"`
          }
          description={`No matching action or open tab. Press Enter to open in ${browser}.`}
          actions={
            <ActionPanel>
              <Action
                title={looksLikeUrl(trimmedSearch) ? `Open URL in ${browser}` : `Search Google in ${browser}`}
                icon={Icon.Globe}
                onAction={() => openFallbackInChrome(trimmedSearch)}
              />
            </ActionPanel>
          }
        />
      )}
      {SECTIONS.map((section) => (
        <List.Section
          key={section.title}
          title={section.title}
          subtitle={section.title === "Tab" && activeContext ? `Active: ${activeContext}` : undefined}
        >
          {section.actions.map((action) => (
            <List.Item
              key={action.id}
              title={action.title}
              subtitle={action.subtitle}
              icon={action.icon}
              keywords={action.keywords}
              actions={
                <ActionPanel>
                  {action.opens ? (
                    <Action.Push
                      title={
                        action.opens === "split"
                          ? "Choose Page"
                          : action.opens === "old"
                            ? "Review Old Tabs"
                            : action.opens === "restore"
                              ? "Choose Tab"
                              : "Open"
                      }
                      icon={Icon.ArrowRight}
                      target={
                        action.opens === "split" ? (
                          <SplitViewWith />
                        ) : action.opens === "old" ? (
                          <CloseOldTabs />
                        ) : action.opens === "group" ? (
                          <GroupTabsWithAI />
                        ) : action.opens === "restore" ? (
                          <RestoreClosedTabs />
                        ) : (
                          <SearchTabs />
                        )
                      }
                    />
                  ) : (
                    <Action title="Run" icon={Icon.ArrowRight} onAction={() => execute(action)} />
                  )}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
      {showTabs && (
        <List.Section title="Tabs" subtitle={`${tabs.length} open`}>
          {tabs.map((tab) => (
            <List.Item
              key={`${tab.windowId}-${tab.id}`}
              title={tab.title || tab.url}
              subtitle={hostnameOf(tab.url)}
              icon={faviconFor(tab.url)}
              keywords={[tab.url]}
              accessories={tab.isActive ? [{ tag: { value: "Active", color: Color.Green } }] : []}
              actions={
                <ActionPanel>
                  <Action title="Switch to Tab" icon={Icon.ArrowRight} onAction={() => switchToTab(tab)} />
                  <Action.CopyToClipboard
                    title="Copy URL"
                    content={tab.url}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                  <Action.CopyToClipboard
                    title="Copy URL as Markdown"
                    content={formatMarkdownLink(tab.title, tab.url)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action
                    title="Open as App Window"
                    icon={Icon.Window}
                    shortcut={Keyboard.Shortcut.Common.OpenWith}
                    onAction={async () => {
                      await closeMainWindow({ clearRootSearch: true });
                      await openUrlAsAppWindow(tab.url);
                    }}
                  />
                  <Action
                    title="Close Tab"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => handleCloseTab(tab)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {bookmarks.length > 0 && (
        <List.Section title="Bookmarks" subtitle={`${bookmarks.length}`}>
          {bookmarks.map((bookmark) => (
            <UrlItem
              key={bookmark.id}
              title={bookmark.title}
              subtitle={bookmark.folder}
              url={bookmark.url}
              keywords={[bookmark.folder]}
            />
          ))}
        </List.Section>
      )}
      {history.length > 0 && (
        <List.Section title="History" subtitle={`${history.length}`}>
          {history.map((entry) => (
            <UrlItem
              key={entry.id}
              title={entry.title}
              subtitle={hostnameOf(entry.url)}
              url={entry.url}
              accessories={[{ date: entry.lastVisit, tooltip: `Last visited in ${entry.profile}` }]}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
