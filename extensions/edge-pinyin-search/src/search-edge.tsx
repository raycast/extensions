import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  closeMainWindow,
  environment,
  showToast,
} from "@raycast/api";
import { getFavicon, showFailureToast, usePromise } from "@raycast/utils";
import fs from "fs";
import path from "path";
import { useCallback, useMemo, useRef, useState } from "react";
import { closeEdgeTab, EdgeProfileInfo, focusEdgeTab, getEdgeBookmarks, getEdgeTabs, openInEdge } from "./edge";
import { FaviconLookup, loadCachedFaviconsSync, loadEdgeFavicons } from "./favicons";
import { prepareItem, search, SearchableItem } from "./pinyin-search";

const MAX_RENDER = 100;
const FILTER_STATE_PATH = path.join(environment.supportPath, "filter-state.json");
const TABS_CACHE_PATH = path.join(environment.supportPath, "tabs-cache.json");

function readSavedFilter(profiles: EdgeProfileInfo[]): string {
  try {
    if (!fs.existsSync(FILTER_STATE_PATH)) return "all";
    const data = JSON.parse(fs.readFileSync(FILTER_STATE_PATH, "utf8")) as { filterValue?: string };
    const val = data.filterValue;
    if (!val) return "all";
    if (val === "all" || val === "tab" || val === "bookmark") return val;
    if (val.startsWith("profile:")) {
      const dir = val.slice("profile:".length);
      if (profiles.some((p) => p.dir === dir)) return val;
    }
  } catch {
    // Ignore corrupted state file
  }
  return "all";
}

function saveFilter(val: string) {
  try {
    fs.mkdirSync(environment.supportPath, { recursive: true });
    fs.writeFileSync(FILTER_STATE_PATH, JSON.stringify({ filterValue: val }), "utf8");
  } catch {
    // Ignore write failures
  }
}

function readCachedTabs(): SearchableItem[] {
  try {
    if (!fs.existsSync(TABS_CACHE_PATH)) return [];
    const data = JSON.parse(fs.readFileSync(TABS_CACHE_PATH, "utf8")) as SearchableItem[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveCachedTabs(tabs: SearchableItem[]) {
  try {
    fs.mkdirSync(environment.supportPath, { recursive: true });
    fs.writeFileSync(TABS_CACHE_PATH, JSON.stringify(tabs), "utf8");
  } catch {
    // Ignore write failures
  }
}

function formatUrl(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function isPublicHttpUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h.endsWith(".local") ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function itemIcon(item: SearchableItem, favicons: FaviconLookup | null) {
  const localIcon = favicons?.resolve(item.url, item.profileDir);
  if (localIcon) {
    return { source: localIcon };
  }
  const icon = item.type === "tab" ? Icon.Window : Icon.Bookmark;
  if (!isPublicHttpUrl(item.url)) {
    return { source: icon, tintColor: Color.Blue };
  }
  return getFavicon(item.url, { fallback: icon });
}

interface LoadedData {
  items: SearchableItem[];
  profiles: EdgeProfileInfo[];
  favicons: FaviconLookup | null;
  tabsError?: string;
}

export default function Command() {
  // Read bookmarks, cached tabs, cached favicons, and saved filter once on mount
  // to avoid duplicate startup reads and prevent Frame 0 icon/list flicker.
  const initialData = useMemo(() => {
    const { bookmarks, profiles } = getEdgeBookmarks();
    const preparedBookmarks = bookmarks.map((it) => prepareItem(it));
    const cachedTabs = readCachedTabs().map((it) => prepareItem(it));
    const cachedFavicons = loadCachedFaviconsSync(environment.supportPath);
    const savedFilter = readSavedFilter(profiles);
    return { preparedBookmarks, profiles, cachedTabs, cachedFavicons, savedFilter };
  }, []);

  const [searchText, setSearchText] = useState("");
  const [filterValue, setFilterValue] = useState(initialData.savedFilter);
  const isFirstLoadRef = useRef(true);

  const handleFilterChange = useCallback((next: string) => {
    setFilterValue(next);
    saveFilter(next);
  }, []);

  const {
    data,
    error: loadError,
    isLoading,
    revalidate,
  } = usePromise(async (): Promise<LoadedData> => {
    let preparedBookmarks = initialData.preparedBookmarks;
    let detectedProfiles = initialData.profiles;

    if (isFirstLoadRef.current) {
      isFirstLoadRef.current = false;
    } else {
      const fresh = getEdgeBookmarks();
      preparedBookmarks = fresh.bookmarks.map((it) => prepareItem(it));
      detectedProfiles = fresh.profiles;
    }

    const [{ tabs, error: tabsError }, faviconRes] = await Promise.all([
      getEdgeTabs(),
      loadEdgeFavicons(
        detectedProfiles.map((p) => p.dir),
        environment.supportPath,
      ).catch(() => ({ lookup: initialData.cachedFavicons, changed: false })),
    ]);

    const preparedTabs = tabs.map((it) => prepareItem(it));
    if (!tabsError) {
      saveCachedTabs(tabs);
    }

    return {
      items: [...preparedTabs, ...preparedBookmarks],
      profiles: detectedProfiles,
      favicons: faviconRes.lookup,
      tabsError,
    };
  });

  const activeItems = useMemo(() => {
    if (data) return data.items;
    return [...initialData.cachedTabs, ...initialData.preparedBookmarks];
  }, [data, initialData]);

  const activeProfiles = data?.profiles ?? initialData.profiles;
  const activeFavicons = data?.favicons ?? initialData.cachedFavicons;
  const tabsError = data?.tabsError ?? (loadError ? loadError.message : undefined);

  const { tabResults, bookmarkResults } = useMemo(() => {
    let source = activeItems;
    let scope: "all" | "tab" | "bookmark" = "all";

    if (filterValue === "tab" || filterValue === "bookmark") {
      scope = filterValue;
    } else if (filterValue.startsWith("profile:")) {
      const targetDir = filterValue.slice("profile:".length);
      source = activeItems.filter((it) => it.type === "tab" || it.profileDir === targetDir);
    }

    const matched = search(source, searchText, scope).slice(0, MAX_RENDER);
    const tabs = matched.filter((r) => r.item.type === "tab");
    const bms = matched.filter((r) => r.item.type === "bookmark");
    return { tabResults: tabs, bookmarkResults: bms };
  }, [activeItems, searchText, filterValue]);

  const showProfileTag = activeProfiles.length > 1 && !filterValue.startsWith("profile:");
  const showTabsErrorEmptyView =
    !isLoading && Boolean(tabsError) && tabResults.length === 0 && bookmarkResults.length === 0;
  const showTabsErrorBanner = !isLoading && Boolean(tabsError) && filterValue !== "bookmark" && !showTabsErrorEmptyView;

  const handleFocusTab = async (item: SearchableItem) => {
    if (item.windowId == null || !item.tabId) return;
    try {
      await focusEdgeTab(item.windowId, item.tabId);
      await closeMainWindow();
    } catch (err) {
      await showFailureToast(err, { title: "Could Not Switch Tab" });
    }
  };

  const handleCloseTab = async (item: SearchableItem) => {
    if (item.windowId == null || !item.tabId) return;
    try {
      await closeEdgeTab(item.windowId, item.tabId);
      await showToast({ style: Toast.Style.Success, title: "Tab Closed" });
      revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Could Not Close Tab" });
    }
  };

  const handleOpenBookmark = async (url: string, inCurrentTab = false) => {
    try {
      await openInEdge(url, inCurrentTab);
      await closeMainWindow();
    } catch (err) {
      await showFailureToast(err, { title: "Could Not Open Bookmark" });
    }
  };

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search Edge tabs and bookmarks"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Scope" value={filterValue} onChange={handleFilterChange}>
          <List.Dropdown.Item title="All" value="all" icon={Icon.MagnifyingGlass} />
          <List.Dropdown.Item title="Open Tabs" value="tab" icon={Icon.Window} />
          <List.Dropdown.Item title="Bookmarks" value="bookmark" icon={Icon.Bookmark} />
          {activeProfiles.length > 1 && (
            <List.Dropdown.Section title="Filter by Edge Profile">
              {activeProfiles.map((p) => (
                <List.Dropdown.Item
                  key={p.dir}
                  title={`Profile: ${p.name}`}
                  value={`profile:${p.dir}`}
                  icon={Icon.Person}
                />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {showTabsErrorEmptyView ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load Open Tabs"
          description={`Grant Automation permission in System Settings → Privacy & Security → Automation → Raycast → Microsoft Edge.\n\n${tabsError}`}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="No Matching Tabs or Bookmarks"
            description="Search by English, Chinese, full Pinyin, initials, or mixed prefixes"
          />
        )
      )}

      {showTabsErrorBanner && (
        <List.Section title="Open Tabs">
          <List.Item
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            title="Could Not Load Microsoft Edge Tabs"
            subtitle="Allow Automation for Raycast → Microsoft Edge in System Settings"
            accessories={[{ tag: { value: "Permission Required", color: Color.Red } }]}
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {tabResults.length > 0 && (
        <List.Section title="Open Tabs" subtitle={`${tabResults.length}`}>
          {tabResults.map(({ item }) => (
            <List.Item
              key={item.id}
              icon={itemIcon(item, activeFavicons)}
              title={item.title}
              subtitle={formatUrl(item.url)}
              accessories={[
                {
                  tag: {
                    value:
                      item.active && item.currentWindow
                        ? "Active Tab"
                        : item.currentWindow
                          ? "Open Tab"
                          : "Other Window",
                    color: item.active && item.currentWindow ? Color.Blue : Color.SecondaryText,
                  },
                },
              ]}
              actions={
                <ActionPanel>
                  <Action title="Switch to Tab" icon={Icon.Window} onAction={() => handleFocusTab(item)} />
                  <Action.CopyToClipboard
                    title="Copy URL"
                    content={item.url}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action.CopyToClipboard
                    title="Copy Title and URL"
                    content={`${item.title}\n${item.url}`}
                    shortcut={Keyboard.Shortcut.Common.CopyName}
                  />
                  <Action
                    title="Close Tab"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["cmd"], key: "backspace" }}
                    onAction={() => handleCloseTab(item)}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {bookmarkResults.length > 0 && (
        <List.Section title="Bookmarks" subtitle={`${bookmarkResults.length}`}>
          {bookmarkResults.map(({ item }) => {
            const folderLabel = item.folderPath || "Bookmarks";
            const badgeText = showProfileTag && item.profileName ? `${item.profileName} · ${folderLabel}` : folderLabel;
            return (
              <List.Item
                key={item.id}
                icon={itemIcon(item, activeFavicons)}
                title={item.title}
                subtitle={formatUrl(item.url)}
                accessories={[{ tag: badgeText }]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Open in New Tab"
                      icon={Icon.Globe}
                      onAction={() => handleOpenBookmark(item.url, false)}
                    />
                    <Action
                      title="Open in Current Tab"
                      icon={Icon.ArrowRight}
                      onAction={() => handleOpenBookmark(item.url, true)}
                    />
                    <Action.CopyToClipboard
                      title="Copy URL"
                      content={item.url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action.CopyToClipboard
                      title="Copy Title and URL"
                      content={`${item.title}\n${item.url}`}
                      shortcut={Keyboard.Shortcut.Common.CopyName}
                    />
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
        </List.Section>
      )}
    </List>
  );
}
