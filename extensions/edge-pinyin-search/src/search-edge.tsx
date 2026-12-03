import { Action, ActionPanel, Color, Icon, List, Toast, closeMainWindow, environment, showToast } from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import fs from "fs";
import path from "path";
import { useCallback, useEffect, useMemo, useState } from "react";
import { closeEdgeTab, EdgeProfileInfo, focusEdgeTab, getEdgeBookmarks, getEdgeTabs, openInEdge } from "./edge";
import { FaviconLookup, loadEdgeFavicons } from "./favicons";
import { prepareItem, search, SearchableItem } from "./pinyin-search";

const MAX_RENDER = 100;
const FILTER_STATE_PATH = path.join(environment.supportPath, "filter-state.json");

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

export default function Command() {
  const initialBookmarks = useMemo(() => getEdgeBookmarks(), []);
  const [searchText, setSearchText] = useState("");
  const [filterValue, setFilterValue] = useState(() => readSavedFilter(initialBookmarks.profiles));
  const [items, setItems] = useState<SearchableItem[]>(() => initialBookmarks.bookmarks.map((it) => prepareItem(it)));
  const [profiles, setProfiles] = useState<EdgeProfileInfo[]>(initialBookmarks.profiles);
  const [favicons, setFavicons] = useState<FaviconLookup | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const handleFilterChange = useCallback((next: string) => {
    setFilterValue(next);
    saveFilter(next);
  }, []);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [{ tabs }, { bookmarks, profiles: detectedProfiles }] = await Promise.all([
        getEdgeTabs(),
        Promise.resolve(getEdgeBookmarks()),
      ]);
      setProfiles(detectedProfiles);
      setItems([...tabs, ...bookmarks].map((it) => prepareItem(it)));
      const lookup = await loadEdgeFavicons(
        detectedProfiles.map((p) => p.dir),
        environment.supportPath,
      );
      setFavicons(lookup);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const { tabResults, bookmarkResults } = useMemo(() => {
    let source = items;
    let scope: "all" | "tab" | "bookmark" = "all";

    if (filterValue === "tab" || filterValue === "bookmark") {
      scope = filterValue;
    } else if (filterValue.startsWith("profile:")) {
      const targetDir = filterValue.slice("profile:".length);
      source = items.filter((it) => it.type === "tab" || it.profileDir === targetDir);
    }

    const matched = search(source, searchText, scope).slice(0, MAX_RENDER);
    const tabs = matched.filter((r) => r.item.type === "tab");
    const bms = matched.filter((r) => r.item.type === "bookmark");
    return { tabResults: tabs, bookmarkResults: bms };
  }, [items, searchText, filterValue]);

  const showProfileTag = profiles.length > 1 && !filterValue.startsWith("profile:");

  const handleFocusTab = async (item: SearchableItem) => {
    if (item.windowId == null || item.tabIndex == null) return;
    try {
      await focusEdgeTab(item.windowId, item.tabIndex);
      await closeMainWindow();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "切换标签页失败",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleCloseTab = async (item: SearchableItem) => {
    if (item.windowId == null || item.tabIndex == null) return;
    try {
      await closeEdgeTab(item.windowId, item.tabIndex);
      await showToast({ style: Toast.Style.Success, title: "已关闭标签页" });
      await loadAll();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "关闭标签页失败",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleOpenBookmark = async (url: string, inCurrentTab = false) => {
    try {
      await openInEdge(url, inCurrentTab);
      await closeMainWindow();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "打开书签失败",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="搜索 Edge 标签页和书签"
      searchBarAccessory={
        <List.Dropdown tooltip="筛选范围" value={filterValue} onChange={handleFilterChange}>
          <List.Dropdown.Item title="全部" value="all" icon={Icon.MagnifyingGlass} />
          <List.Dropdown.Item title="仅标签页" value="tab" icon={Icon.Window} />
          <List.Dropdown.Item title="仅书签" value="bookmark" icon={Icon.Bookmark} />
          {profiles.length > 1 && (
            <List.Dropdown.Section title="按 Edge 配置文件筛选">
              {profiles.map((p) => (
                <List.Dropdown.Item
                  key={p.dir}
                  title={`配置文件：${p.name}`}
                  value={`profile:${p.dir}`}
                  icon={Icon.Person}
                />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="未找到匹配的标签页或书签"
        description="支持中文、全拼、首字母与任意前缀混拼"
      />

      {tabResults.length > 0 && (
        <List.Section title="已打开的标签页" subtitle={`${tabResults.length}`}>
          {tabResults.map(({ item }) => (
            <List.Item
              key={item.id}
              icon={itemIcon(item, favicons)}
              title={item.title}
              subtitle={formatUrl(item.url)}
              accessories={[
                {
                  tag: {
                    value: item.active && item.currentWindow ? "当前标签" : item.currentWindow ? "标签页" : "其他窗口",
                    color: item.active && item.currentWindow ? Color.Blue : Color.SecondaryText,
                  },
                },
              ]}
              actions={
                <ActionPanel>
                  <Action title="切换到该标签页" icon={Icon.Window} onAction={() => handleFocusTab(item)} />
                  <Action.CopyToClipboard
                    title="复制链接"
                    content={item.url}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                  <Action.CopyToClipboard
                    title="复制标题和链接"
                    content={`${item.title}\n${item.url}`}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                  />
                  <Action
                    title="关闭该标签页"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["cmd"], key: "backspace" }}
                    onAction={() => handleCloseTab(item)}
                  />
                  <Action
                    title="刷新列表"
                    icon={Icon.ArrowClockwise}
                    shortcut={{ modifiers: ["cmd"], key: "r" }}
                    onAction={loadAll}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {bookmarkResults.length > 0 && (
        <List.Section title="书签" subtitle={`${bookmarkResults.length}`}>
          {bookmarkResults.map(({ item }) => {
            const folderLabel = item.folderPath || "书签";
            const badgeText = showProfileTag && item.profileName ? `${item.profileName} · ${folderLabel}` : folderLabel;
            return (
              <List.Item
                key={item.id}
                icon={itemIcon(item, favicons)}
                title={item.title}
                subtitle={formatUrl(item.url)}
                accessories={[{ tag: badgeText }]}
                actions={
                  <ActionPanel>
                    <Action
                      title="在 Edge 新标签页打开"
                      icon={Icon.Globe}
                      onAction={() => handleOpenBookmark(item.url, false)}
                    />
                    <Action
                      title="在 Edge 当前标签页打开"
                      icon={Icon.ArrowRight}
                      shortcut={{ modifiers: ["cmd"], key: "return" }}
                      onAction={() => handleOpenBookmark(item.url, true)}
                    />
                    <Action.CopyToClipboard
                      title="复制链接"
                      content={item.url}
                      shortcut={{ modifiers: ["cmd"], key: "c" }}
                    />
                    <Action.CopyToClipboard
                      title="复制标题和链接"
                      content={`${item.title}\n${item.url}`}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                    />
                    <Action
                      title="刷新列表"
                      icon={Icon.ArrowClockwise}
                      shortcut={{ modifiers: ["cmd"], key: "r" }}
                      onAction={loadAll}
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
