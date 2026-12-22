import { useEffect, useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, type LaunchProps, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  ErrorEmptyView,
  RuTrackerCommonSection,
  handleAddBookmarkAction,
  handleDownloadTorrentAction,
} from "./components/CommonActions";
import { FileListView } from "./components/FileListView";
import { TopicDetailView } from "./components/TopicDetailView";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatCount,
  formatShortDate,
  getStatusBadge,
  modShortcut,
} from "./lib/format";
import { getForumTree, searchTrackerPage } from "./lib/service";
import type { ExtensionPreferences, TrackerSearchItem, TrackerSortField } from "./lib/types";
import { useSessionVersion } from "./lib/use-session-version";

const SORT_OPTIONS: Array<{ value: TrackerSortField; title: string }> = [
  { value: "seeders", title: "Seeders (Most First)" },
  { value: "date", title: "Registered Date (Newest First)" },
  { value: "size", title: "Size (Largest First)" },
  { value: "downloads", title: "Downloads (Most First)" },
  { value: "leechers", title: "Leechers (Most First)" },
  { value: "title", title: "Title (A–Z)" },
];

const SORT_SHORT_LABELS: Record<TrackerSortField, string> = {
  seeders: "Seeders",
  date: "Date",
  size: "Size",
  downloads: "Downloads",
  leechers: "Leechers",
  title: "Title",
};

interface SearchMeta {
  key: string;
  totalResults?: number;
  totalPages: number;
  cappedAt500?: boolean;
  forumMessage?: string;
}

function buildSearchDetailMarkdown(item: TrackerSearchItem): string {
  const badge = getStatusBadge({
    code: item.status_code,
    symbol: item.status_symbol,
    status: item.status,
  });

  const rows: Array<[string, string]> = [];
  if (item.forum_name) rows.push(["Forum", escapeMarkdownText(item.forum_name)]);
  if (badge) rows.push(["Status", escapeMarkdownText(badge.label)]);
  if (item.size_human) rows.push(["Size", escapeMarkdownText(item.size_human)]);
  rows.push(["Seeders", formatCount(item.seeders)]);
  rows.push(["Leechers", formatCount(item.leechers)]);
  if (item.downloads !== undefined) rows.push(["Downloads", formatCount(item.downloads)]);
  if (item.registered_at) rows.push(["Registered", escapeMarkdownText(formatShortDate(item.registered_at))]);
  if (item.author) rows.push(["Author", escapeMarkdownText(item.author)]);
  rows.push(["Topic ID", String(item.topic_id)]);

  return [`## ${escapeMarkdownText(item.title)}`, "", buildKeyValueTable(rows, "Field", "Details")].join("\n");
}

export default function SearchTorrentsCommand(props: LaunchProps) {
  const [searchText, setSearchText] = useState(props.fallbackText ?? "");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sort, setSort] = useState<TrackerSortField>("seeders");
  const [showDetail, setShowDetail] = useState(true);
  const [searchMeta, setSearchMeta] = useState<SearchMeta | null>(null);
  const sessionVersion = useSessionVersion();

  const searchAbortable = useRef<AbortController | undefined>(undefined);
  const treeAbortable = useRef<AbortController | undefined>(undefined);

  // Secondary non-critical background load for category dropdown filter.
  const { data: treeData } = usePromise(
    async () => {
      const prefs = getPreferenceValues<ExtensionPreferences>();
      return getForumTree(prefs, { signal: treeAbortable.current?.signal });
    },
    [],
    {
      abortable: treeAbortable,
      onError: () => {},
    },
  );

  const trimmedQuery = searchText.trim();
  const categoryId = categoryFilter !== "all" ? Number(categoryFilter) : undefined;
  const shouldSearch = trimmedQuery.length >= 2 || categoryId !== undefined;
  const activeKey = `${trimmedQuery}|${categoryFilter}|${sort}|${sessionVersion}`;
  const activeFetchKeyRef = useRef(activeKey);
  const [errorState, setErrorState] = useState<{ key: string; error: Error } | null>(null);

  const {
    data,
    error: baseError,
    isLoading,
    pagination,
    revalidate,
  } = usePromise(
    (query: string, catId: number | undefined, sortField: TrackerSortField, sv: number) =>
      async (options: { page: number; cursor?: string }) => {
        const key = `${query}|${catId ?? "all"}|${sortField}|${sv}`;
        activeFetchKeyRef.current = key;
        const prefs = getPreferenceValues<ExtensionPreferences>();
        const pageNum = options.page + 1;
        const result = await searchTrackerPage(prefs, {
          query,
          categoryId: catId,
          sort: sortField,
          order: sortField === "title" ? "asc" : "desc",
          page: pageNum,
          searchId: options.cursor,
          signal: searchAbortable.current?.signal,
        });

        if (pageNum === 1) {
          setSearchMeta({
            key,
            totalResults: result.total_results,
            totalPages: result.total_pages,
            cappedAt500: result.capped_at_500,
            forumMessage: result.forum_message,
          });
        }

        return {
          data: result.items,
          hasMore: result.has_next && Boolean(result.search_id),
          cursor: result.search_id ?? options.cursor,
        };
      },
    [trimmedQuery, categoryId, sort, sessionVersion],
    {
      execute: shouldSearch,
      abortable: searchAbortable,
      failureToastOptions: { title: "Failed to Search RuTracker" },
      onData: () => {
        setErrorState(null);
      },
    },
  );

  useEffect(() => {
    if (baseError) {
      setErrorState({ key: activeFetchKeyRef.current, error: baseError });
    }
  }, [baseError]);

  const scopedError = errorState?.key === activeKey ? errorState.error : undefined;

  const uniqueItems = useMemo(() => {
    const seen = new Set<number>();
    const list: TrackerSearchItem[] = [];
    for (const item of data ?? []) {
      if (seen.has(item.topic_id)) continue;
      seen.add(item.topic_id);
      list.push(item);
    }
    return list;
  }, [data]);

  const activeMeta = searchMeta?.key === activeKey ? searchMeta : null;
  const categories = treeData?.tree.categories ?? [];

  const sectionSubtitle = useMemo(() => {
    const parts: string[] = [`Sorted by ${SORT_SHORT_LABELS[sort]}`];
    if (activeMeta?.totalResults !== undefined) {
      parts.push(
        `${formatCount(uniqueItems.length)} of ${formatCount(activeMeta.totalResults)}${
          activeMeta.cappedAt500 ? "+" : ""
        }`,
      );
    } else if (uniqueItems.length > 0) {
      parts.push(`${formatCount(uniqueItems.length)} loaded`);
    }
    return parts.join(" · ");
  }, [sort, activeMeta, uniqueItems.length]);

  const sortSubmenu = (
    <ActionPanel.Submenu title="Sort Results" icon={Icon.ArrowUpCircle} shortcut={modShortcut(["shift"], "s")}>
      {SORT_OPTIONS.map((opt) => (
        <Action
          key={opt.value}
          title={opt.title}
          icon={sort === opt.value ? Icon.Checkmark : Icon.Circle}
          onAction={() => setSort(opt.value)}
        />
      ))}
    </ActionPanel.Submenu>
  );

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle={true}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      pagination={shouldSearch ? pagination : undefined}
      isShowingDetail={showDetail && uniqueItems.length > 0}
      searchBarPlaceholder="Search RuTracker torrents (e.g., Dune 4K, FLAC, Linux)..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Category" value={categoryFilter} onChange={setCategoryFilter}>
          <List.Dropdown.Item title="All Categories" value="all" />
          {categories.length > 0 && (
            <List.Dropdown.Section title="RuTracker Categories">
              {categories.map((cat) => (
                <List.Dropdown.Item key={cat.id} title={cat.title} value={String(cat.id)} />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {!shouldSearch ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search RuTracker Torrents"
          description="Type at least 2 characters or choose a category from the dropdown. RuTracker tracker search requires signed-in session cookies."
          actions={
            <ActionPanel>
              <RuTrackerCommonSection promoteCookies={true} />
              <ActionPanel.Section title="View">{sortSubmenu}</ActionPanel.Section>
            </ActionPanel>
          }
        />
      ) : scopedError && uniqueItems.length === 0 ? (
        <ErrorEmptyView error={scopedError} onRefresh={revalidate} />
      ) : !isLoading && uniqueItems.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Torrents Found"
          description={activeMeta?.forumMessage || `No RuTracker torrents matched "${trimmedQuery}".`}
          actions={
            <ActionPanel>
              <RuTrackerCommonSection onRefresh={revalidate} primaryRefresh={true} />
              <ActionPanel.Section title="View">{sortSubmenu}</ActionPanel.Section>
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title="Search Results" subtitle={sectionSubtitle}>
          {uniqueItems.map((item) => {
            const badge = getStatusBadge({
              code: item.status_code,
              symbol: item.status_symbol,
              status: item.status,
            });
            const accessories: List.Item.Accessory[] = [];
            if (item.size_human) {
              accessories.push({ tag: { value: item.size_human, color: Color.SecondaryText } });
            }
            accessories.push({
              tag: {
                value: `S ${formatCount(item.seeders)}`,
                color: item.seeders > 0 ? Color.Green : Color.SecondaryText,
              },
              tooltip: `Seeders: ${item.seeders} / Leechers: ${item.leechers}`,
            });
            if (!showDetail && item.leechers > 0) {
              accessories.push({
                tag: { value: `L ${formatCount(item.leechers)}`, color: Color.Orange },
              });
            }
            if (badge) {
              accessories.push({
                icon: { source: badge.icon, tintColor: badge.color },
                tooltip: badge.label,
              });
            }

            return (
              <List.Item
                key={item.topic_id}
                title={item.title}
                subtitle={!showDetail ? item.forum_name : undefined}
                accessories={accessories}
                detail={showDetail ? <List.Item.Detail markdown={buildSearchDetailMarkdown(item)} /> : undefined}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Torrent">
                      <Action.Push
                        title="Inspect Topic"
                        icon={Icon.Eye}
                        target={<TopicDetailView topicRef={item.topic_id} titleHint={item.title} />}
                      />
                      <Action.Push
                        title="View File List"
                        icon={Icon.List}
                        target={<FileListView topicId={item.topic_id} topicTitle={item.title} topicUrl={item.url} />}
                      />
                      <Action.OpenInBrowser
                        title="Open Topic in Browser"
                        url={item.url}
                        shortcut={Keyboard.Shortcut.Common.Open}
                      />
                      <Action
                        title="Download Torrent File"
                        icon={Icon.Download}
                        shortcut={modShortcut(["shift"], "d")}
                        onAction={() => void handleDownloadTorrentAction(item.topic_id)}
                      />
                      <Action
                        title="Add Bookmark"
                        icon={Icon.Bookmark}
                        shortcut={modShortcut(["shift"], "b")}
                        onAction={() => void handleAddBookmarkAction(item.topic_id, item.forum_id)}
                      />
                      <Action.CopyToClipboard
                        title="Copy Topic URL"
                        content={item.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="View">
                      <Action
                        title={showDetail ? "Hide Detail Pane" : "Show Detail Pane"}
                        icon={Icon.Sidebar}
                        shortcut={modShortcut(["shift"], "i")}
                        onAction={() => setShowDetail((v) => !v)}
                      />
                      {sortSubmenu}
                    </ActionPanel.Section>
                    <RuTrackerCommonSection onRefresh={revalidate} />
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
