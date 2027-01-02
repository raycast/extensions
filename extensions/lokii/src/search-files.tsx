import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  getPreferenceValues,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  createRaycastHandoffEnvironment,
  createRaycastKeyValueStorage,
} from "./adapters/raycast-adapters";
import { FileActions } from "./components/FileActions";
import { FileDetailMetadata } from "./components/FileDetailMetadata";
import { LokiiUnavailableView } from "./components/LokiiUnavailableView";
import { useLokiiSearch } from "./hooks/useLokiiSearch";
import { parseExtensionConfig, parseFileTypeFilter } from "./lib/config";
import {
  abbreviatePath,
  formatBytes,
  formatFileTypeLabel,
  formatResultTitle,
  formatSortLabel,
  parentDir,
} from "./lib/format";
import { handoffToLokii } from "./lib/lokii-handoff";
import {
  FILE_TYPE_OPTIONS,
  PAGE_SIZE,
  QUICK_FILTER_PRESETS,
  SearchResultItem,
  composeEffectiveQuery,
} from "./lib/protocol";
import {
  RecentSearchEntry,
  RecentSearchStore,
} from "./lib/recent-search-store";

function buildItemAccessories(item: SearchResultItem): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (item.isOffline) {
    accessories.push({ tag: { value: "Offline", color: Color.Orange } });
  }
  if (!item.isDir && item.size > 0) {
    accessories.push({ text: formatBytes(item.size) });
  }
  if (item.modified > 0) {
    accessories.push({
      date: new Date(item.modified * 1000),
      tooltip: `Modified: ${new Date(item.modified * 1000).toLocaleString()}`,
    });
  }
  return accessories;
}

function buildItemIcon(item: SearchResultItem): List.Item.Props["icon"] {
  if (item.isOffline) {
    return {
      source: item.isDir ? Icon.Folder : Icon.Document,
      tintColor: Color.SecondaryText,
    };
  }
  return { fileIcon: item.path };
}

export default function SearchFilesCommand(props: LaunchProps) {
  const config = parseExtensionConfig(
    getPreferenceValues<Preferences.SearchFiles>(),
  );

  const [isShowingDetail, setIsShowingDetail] = useState<boolean>(
    config.showDetailByDefault,
  );
  const [recentSearches, setRecentSearches] = useState<
    readonly RecentSearchEntry[]
  >([]);

  const historyStoreRef = useRef<RecentSearchStore | null>(null);
  if (!historyStoreRef.current) {
    historyStoreRef.current = new RecentSearchStore(
      createRaycastKeyValueStorage(),
    );
  }

  const handoffEnv = useMemo(() => createRaycastHandoffEnvironment(), []);

  useEffect(() => {
    const store = historyStoreRef.current;
    if (!store) {
      return;
    }
    const unsubscribe = store.subscribe(setRecentSearches);
    void store.load().catch(() => {});
    return unsubscribe;
  }, []);

  const {
    snapshot,
    setQuery,
    setFileType,
    applySearch,
    setSort,
    setIncludeOffline,
    toggleIncludeOffline,
    loadMore,
    refresh,
    startLokii,
    removeItemByPath,
  } = useLokiiSearch({
    initialQuery: props.fallbackText ?? "",
    initialSort: config.defaultSort,
    includeOffline: config.includeOffline,
    socketPath: config.socketPath,
  });

  const commitHistory = useCallback((entry: RecentSearchEntry) => {
    void historyStoreRef.current?.commit(entry).catch(() => {});
  }, []);

  const handleRemoveHistoryItem = useCallback((entry: RecentSearchEntry) => {
    void historyStoreRef.current?.remove(entry).catch((error: unknown) => {
      void showFailureToast(error, {
        title: "Failed to Remove Search History",
      });
    });
  }, []);

  const handleClearHistory = useCallback(() => {
    void historyStoreRef.current?.clear().catch((error: unknown) => {
      void showFailureToast(error, {
        title: "Failed to Clear Recent Searches",
      });
    });
  }, []);

  const { view } = snapshot;
  const showDetailNow = isShowingDetail && view.kind === "results";

  const renderContent = () => {
    switch (view.kind) {
      case "checking":
        return null;

      case "unavailable":
        return (
          <LokiiUnavailableView
            reason={view.reason}
            onStartLokii={startLokii}
            onRetry={refresh}
          />
        );

      case "home":
        return (
          <>
            {recentSearches.length > 0 ? (
              <List.Section title="Recent Searches">
                {recentSearches.map((entry) => {
                  const effectiveQuery = composeEffectiveQuery(
                    entry.rawQuery,
                    entry.fileType,
                  );
                  const accessories: List.Item.Accessory[] =
                    entry.fileType === "all"
                      ? [{ text: "Recent" }]
                      : entry.rawQuery.length > 0
                        ? [
                            { tag: formatFileTypeLabel(entry.fileType) },
                            { text: "Recent" },
                          ]
                        : [{ tag: effectiveQuery }, { text: "Recent" }];

                  return (
                    <List.Item
                      key={`recent-${entry.fileType}-${entry.rawQuery}`}
                      title={
                        entry.rawQuery || formatFileTypeLabel(entry.fileType)
                      }
                      icon={Icon.Clock}
                      accessories={accessories}
                      actions={
                        <ActionPanel>
                          <ActionPanel.Section>
                            <Action
                              title="Run Search"
                              icon={Icon.MagnifyingGlass}
                              onAction={() =>
                                applySearch(entry.rawQuery, entry.fileType)
                              }
                            />
                            <Action
                              title="Continue in Lokii"
                              icon={Icon.Window}
                              onAction={() =>
                                handoffToLokii(
                                  {
                                    q: effectiveQuery,
                                    window: config.defaultWindow,
                                    sort: snapshot.requestedSort,
                                  },
                                  handoffEnv,
                                )
                              }
                            />
                          </ActionPanel.Section>
                          <ActionPanel.Section>
                            <Action
                              title="Remove from History"
                              icon={Icon.Trash}
                              shortcut={Keyboard.Shortcut.Common.Remove}
                              onAction={() => handleRemoveHistoryItem(entry)}
                            />
                            <Action
                              title="Clear Recent Searches"
                              icon={Icon.Trash}
                              shortcut={Keyboard.Shortcut.Common.RemoveAll}
                              onAction={handleClearHistory}
                            />
                          </ActionPanel.Section>
                        </ActionPanel>
                      }
                    />
                  );
                })}
              </List.Section>
            ) : null}

            <List.Section title="Quick Filters">
              {QUICK_FILTER_PRESETS.map((preset) => {
                const effectiveQuery = composeEffectiveQuery(
                  preset.rawQuery,
                  preset.fileType,
                );
                return (
                  <List.Item
                    key={preset.id}
                    title={preset.title}
                    subtitle={preset.subtitle}
                    icon={Icon.Bolt}
                    accessories={[{ tag: effectiveQuery }]}
                    actions={
                      <ActionPanel>
                        <Action
                          title="Apply Quick Filter"
                          icon={Icon.MagnifyingGlass}
                          onAction={() =>
                            applySearch(preset.rawQuery, preset.fileType)
                          }
                        />
                        <Action
                          title="Continue in Lokii"
                          icon={Icon.Window}
                          onAction={() =>
                            handoffToLokii(
                              {
                                q: effectiveQuery,
                                window: config.defaultWindow,
                                sort: snapshot.requestedSort,
                              },
                              handoffEnv,
                            )
                          }
                        />
                        <Action
                          title="Open Lokii"
                          icon={Icon.AppWindow}
                          onAction={() =>
                            handoffToLokii(
                              { window: config.defaultWindow },
                              handoffEnv,
                            )
                          }
                        />
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          </>
        );

      case "results": {
        const historyEntry: RecentSearchEntry = {
          rawQuery: view.rawQuery,
          fileType: view.fileType,
        };
        const resultsSubtitle = [
          `${view.items.length}${view.hasMore || view.truncated ? "+" : ""} ${view.items.length === 1 ? "item" : "items"}`,
          `Sorted by ${formatSortLabel(view.effectiveSort)}`,
          snapshot.includeOffline ? null : "Online Only",
        ]
          .filter((part): part is string => Boolean(part))
          .join(" · ");

        return (
          <List.Section title="Results" subtitle={resultsSubtitle}>
            {view.items.map((item) => (
              <List.Item
                key={item.path}
                id={item.path}
                title={formatResultTitle(item)}
                subtitle={
                  showDetailNow
                    ? undefined
                    : abbreviatePath(parentDir(item.path))
                }
                icon={buildItemIcon(item)}
                quickLook={
                  item.isOffline
                    ? undefined
                    : { path: item.path, name: item.name }
                }
                accessories={
                  showDetailNow ? undefined : buildItemAccessories(item)
                }
                detail={
                  showDetailNow ? <FileDetailMetadata item={item} /> : undefined
                }
                actions={
                  <FileActions
                    item={item}
                    historyEntry={historyEntry}
                    effectiveQuery={view.effectiveQuery}
                    activeSort={view.effectiveSort}
                    defaultWindow={config.defaultWindow}
                    includeOffline={snapshot.includeOffline}
                    isShowingDetail={isShowingDetail}
                    onChangeSort={setSort}
                    onToggleOffline={toggleIncludeOffline}
                    onToggleDetail={() => setIsShowingDetail((prev) => !prev)}
                    onRefresh={refresh}
                    onCommitHistory={commitHistory}
                    onItemTrashed={removeItemByPath}
                  />
                }
              />
            ))}
          </List.Section>
        );
      }

      case "empty": {
        const handoffParams = {
          q: view.effectiveQuery,
          window: config.defaultWindow,
          sort: snapshot.requestedSort,
        };

        if (view.reason === "error") {
          return (
            <List.EmptyView
              icon={Icon.Warning}
              title="Search Failed"
              description={view.errorMessage ?? "Failed to query Lokii."}
              actions={
                <ActionPanel>
                  <Action
                    title="Retry Search"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={refresh}
                  />
                  <Action
                    title="Continue in Lokii"
                    icon={Icon.MagnifyingGlass}
                    onAction={() => handoffToLokii(handoffParams, handoffEnv)}
                  />
                </ActionPanel>
              }
            />
          );
        }

        if (view.reason === "excluded") {
          return (
            <List.EmptyView
              icon={Icon.ExclamationMark}
              title="Excluded by Lokii Index Rule"
              description={`This path matches Lokii's exclusion rule "${view.hint}". Open Lokii Preferences to adjust index rules or troubleshoot the path.`}
              actions={
                <ActionPanel>
                  <Action
                    title="Continue in Lokii"
                    icon={Icon.MagnifyingGlass}
                    onAction={() => handoffToLokii(handoffParams, handoffEnv)}
                  />
                  {snapshot.fileType !== "all" ? (
                    <Action
                      title="Reset File Type Filter"
                      icon={Icon.ArrowCounterClockwise}
                      onAction={() => setFileType("all")}
                    />
                  ) : null}
                  <Action
                    title="Refresh Results"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={refresh}
                  />
                </ActionPanel>
              }
            />
          );
        }

        return (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="No Matching Files"
            description={
              snapshot.fileType !== "all"
                ? "Try broadening your query or resetting the file type filter."
                : "Try a different keyword, pinyin initials, wildcard, or Lokii filter syntax."
            }
            actions={
              <ActionPanel>
                <Action
                  title="Continue in Lokii"
                  icon={Icon.MagnifyingGlass}
                  onAction={() => handoffToLokii(handoffParams, handoffEnv)}
                />
                {snapshot.fileType !== "all" ? (
                  <Action
                    title="Reset File Type Filter"
                    icon={Icon.ArrowCounterClockwise}
                    onAction={() => setFileType("all")}
                  />
                ) : null}
                {!snapshot.includeOffline ? (
                  <Action
                    title="Include Offline Volumes"
                    icon={Icon.Eye}
                    onAction={() => setIncludeOffline(true)}
                  />
                ) : null}
                <Action
                  title="Refresh Results"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={refresh}
                />
              </ActionPanel>
            }
          />
        );
      }
    }
  };

  return (
    <List
      filtering={false}
      isLoading={snapshot.isLoading}
      isShowingDetail={showDetailNow}
      searchText={snapshot.rawQuery}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search files with Lokii (e.g. ext:pdf, size:>50m, in:Downloads)…"
      pagination={
        view.kind === "results"
          ? {
              hasMore: view.hasMore,
              pageSize: PAGE_SIZE,
              onLoadMore: loadMore,
            }
          : undefined
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by File Type"
          value={snapshot.fileType}
          onChange={(nextValue) => {
            const parsed = parseFileTypeFilter(nextValue);
            if (parsed) {
              setFileType(parsed);
            }
          }}
        >
          {FILE_TYPE_OPTIONS.map((option) => (
            <List.Dropdown.Item
              key={option.value}
              title={option.title}
              value={option.value}
            />
          ))}
        </List.Dropdown>
      }
    >
      {renderContent()}
    </List>
  );
}
