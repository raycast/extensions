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

type SearchScope = "all" | "tab" | "bookmark";

interface SavedFilterState {
  scope: SearchScope;
  profileDir: string; // "all" or Edge profile directory name (e.g. "Default", "Profile 1")
}

function readSavedFilter(profiles: EdgeProfileInfo[]): SavedFilterState {
  const fallback: SavedFilterState = { scope: "all", profileDir: "all" };
  try {
    if (!fs.existsSync(FILTER_STATE_PATH)) return fallback;
    const raw = JSON.parse(fs.readFileSync(FILTER_STATE_PATH, "utf8")) as {
      scope?: string;
      profileDir?: string;
      filterValue?: string;
    };
    let scope: SearchScope = "all";
    let profileDir = "all";

    if (raw.scope === "all" || raw.scope === "tab" || raw.scope === "bookmark") {
      scope = raw.scope;
    }
    if (typeof raw.profileDir === "string") {
      if (raw.profileDir === "all" || profiles.some((p) => p.dir === raw.profileDir)) {
        profileDir = raw.profileDir;
      }
    } else if (typeof raw.filterValue === "string") {
      // Backward compatibility with previous single-value filter format
      if (raw.filterValue === "all" || raw.filterValue === "tab" || raw.filterValue === "bookmark") {
        scope = raw.filterValue;
      } else if (raw.filterValue.startsWith("profile:")) {
        const dir = raw.filterValue.slice("profile:".length);
        if (profiles.some((p) => p.dir === dir)) profileDir = dir;
      }
    }
    return { scope, profileDir };
  } catch {
    return fallback;
  }
}

function saveFilter(state: SavedFilterState) {
  try {
    fs.mkdirSync(environment.supportPath, { recursive: true });
    fs.writeFileSync(FILTER_STATE_PATH, JSON.stringify(state), "utf8");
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

const SCOPE_LABELS: Record<SearchScope, string> = {
  all: "All",
  tab: "Open Tabs",
  bookmark: "Bookmarks",
};

const SCOPE_ICONS: Record<SearchScope, Icon> = {
  all: Icon.MagnifyingGlass,
  tab: Icon.Window,
  bookmark: Icon.Bookmark,
};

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
  const [scope, setScope] = useState<SearchScope>(initialData.savedFilter.scope);
  const [profileDir, setProfileDir] = useState<string>(initialData.savedFilter.profileDir);
  const [dropdownTick, setDropdownTick] = useState(0);
  const isFirstLoadRef = useRef(true);

  const updateScope = useCallback(
    (nextScope: SearchScope) => {
      setScope(nextScope);
      saveFilter({ scope: nextScope, profileDir });
      setDropdownTick((t) => t + 1);
    },
    [profileDir],
  );

  const updateProfile = useCallback(
    (nextProfileDir: string) => {
      setProfileDir(nextProfileDir);
      saveFilter({ scope, profileDir: nextProfileDir });
      setDropdownTick((t) => t + 1);
    },
    [scope],
  );

  const handleDropdownChange = useCallback(
    (next: string) => {
      if (next.startsWith("set-scope:")) {
        const val = next.slice("set-scope:".length);
        if (val === "all" || val === "tab" || val === "bookmark") {
          updateScope(val);
        }
      } else if (next.startsWith("set-profile:")) {
        const val = next.slice("set-profile:".length);
        updateProfile(val);
      }
    },
    [updateScope, updateProfile],
  );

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

  const effectiveProfileDir = useMemo(() => {
    if (profileDir === "all") return "all";
    return activeProfiles.some((p) => p.dir === profileDir) ? profileDir : "all";
  }, [profileDir, activeProfiles]);

  const activeProfileName = useMemo(() => {
    if (effectiveProfileDir === "all") return null;
    return activeProfiles.find((p) => p.dir === effectiveProfileDir)?.name ?? null;
  }, [effectiveProfileDir, activeProfiles]);

  const { tabResults, bookmarkResults } = useMemo(() => {
    let source = activeItems;
    if (effectiveProfileDir !== "all") {
      source = activeItems.filter((it) => it.type === "tab" || it.profileDir === effectiveProfileDir);
    }

    const matched = search(source, searchText, scope).slice(0, MAX_RENDER);
    const tabs = matched.filter((r) => r.item.type === "tab");
    const bms = matched.filter((r) => r.item.type === "bookmark");
    return { tabResults: tabs, bookmarkResults: bms };
  }, [activeItems, searchText, scope, effectiveProfileDir]);

  const showProfileTag = activeProfiles.length > 1 && effectiveProfileDir === "all";
  const showTabsErrorEmptyView =
    !isLoading && Boolean(tabsError) && tabResults.length === 0 && bookmarkResults.length === 0;
  const showTabsErrorBanner = !isLoading && Boolean(tabsError) && scope !== "bookmark" && !showTabsErrorEmptyView;

  const currentDropdownValue = `active:${scope}|${effectiveProfileDir}|${dropdownTick}`;
  const dropdownTitle =
    scope === "tab" || !activeProfileName ? SCOPE_LABELS[scope] : `${SCOPE_LABELS[scope]} · ${activeProfileName}`;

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

  const filterActions = (
    <ActionPanel.Section title="Filter">
      <ActionPanel.Submenu title="Switch Scope" icon={Icon.Filter}>
        <Action
          title="All"
          icon={scope === "all" ? Icon.CheckCircle : Icon.MagnifyingGlass}
          shortcut={{ modifiers: ["cmd"], key: "1" }}
          onAction={() => updateScope("all")}
        />
        <Action
          title="Open Tabs"
          icon={scope === "tab" ? Icon.CheckCircle : Icon.Window}
          shortcut={{ modifiers: ["cmd"], key: "2" }}
          onAction={() => updateScope("tab")}
        />
        <Action
          title="Bookmarks"
          icon={scope === "bookmark" ? Icon.CheckCircle : Icon.Bookmark}
          shortcut={{ modifiers: ["cmd"], key: "3" }}
          onAction={() => updateScope("bookmark")}
        />
      </ActionPanel.Submenu>
      {activeProfiles.length > 1 && (
        <ActionPanel.Submenu title="Switch Edge Profile" icon={Icon.Person}>
          <Action
            title="All Profiles"
            icon={effectiveProfileDir === "all" ? Icon.CheckCircle : Icon.TwoPeople}
            onAction={() => updateProfile("all")}
          />
          {activeProfiles.map((p) => (
            <Action
              key={p.dir}
              title={p.name}
              icon={effectiveProfileDir === p.dir ? Icon.CheckCircle : Icon.Person}
              onAction={() => updateProfile(p.dir)}
            />
          ))}
        </ActionPanel.Submenu>
      )}
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search Edge tabs and bookmarks"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Scope & Edge Profile"
          value={currentDropdownValue}
          onChange={handleDropdownChange}
        >
          <List.Dropdown.Item title={dropdownTitle} value={currentDropdownValue} icon={SCOPE_ICONS[scope]} />
          <List.Dropdown.Section title="Scope">
            <List.Dropdown.Item
              title="All"
              value="set-scope:all"
              icon={scope === "all" ? Icon.CheckCircle : Icon.MagnifyingGlass}
            />
            <List.Dropdown.Item
              title="Open Tabs"
              value="set-scope:tab"
              icon={scope === "tab" ? Icon.CheckCircle : Icon.Window}
            />
            <List.Dropdown.Item
              title="Bookmarks"
              value="set-scope:bookmark"
              icon={scope === "bookmark" ? Icon.CheckCircle : Icon.Bookmark}
            />
          </List.Dropdown.Section>
          {activeProfiles.length > 1 && (
            <List.Dropdown.Section title="Edge Profile (Combinable)">
              <List.Dropdown.Item
                title="All Profiles"
                value="set-profile:all"
                icon={effectiveProfileDir === "all" ? Icon.CheckCircle : Icon.TwoPeople}
              />
              {activeProfiles.map((p) => (
                <List.Dropdown.Item
                  key={p.dir}
                  title={p.name}
                  value={`set-profile:${p.dir}`}
                  icon={effectiveProfileDir === p.dir ? Icon.CheckCircle : Icon.Person}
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
              {filterActions}
            </ActionPanel>
          }
        />
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="No Matching Tabs or Bookmarks"
            description="Search by English, Chinese, full Pinyin, initials, or mixed prefixes"
            actions={<ActionPanel>{filterActions}</ActionPanel>}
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
                {filterActions}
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
                  {filterActions}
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
                    {filterActions}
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
