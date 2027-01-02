import SubmitContent from "./submit-content";
import GetInvolved from "./get-involved";
import { previewTitle, entryOverview } from "./preview";
import { InstallActions } from "./install-actions";
import {
  Action,
  ActionPanel,
  Cache,
  Clipboard,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  type LaunchProps,
  PopToRootType,
  Toast,
  getPreferenceValues,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useFrecencySorting } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  FAVORITES_KEY,
  absoluteDataUrl,
  buildEntrySummary,
  buildContributeEntryUrl,
  buildSuggestChangeUrl,
  categoryLabel,
  entryHasConfigSnippet,
  entryHasInstallCommand,
  entryKey,
  appendSearchPage,
  filterEntriesBySearchText,
  parseFavoriteKeys,
  resolveConfiguredFeedUrl,
  serializeFavoriteKeys,
  sortedCategoryOptions,
  type RaycastEntry,
} from "./feed";
import {
  CreateConfigSnippetAction,
  CreateInstallSnippetAction,
} from "./create-snippet-actions";
import {
  fetchFreshFeed,
  fetchRegistrySearch,
  loadCachedFeed as loadCachedFeedFromRuntime,
  loadEntryDetail,
  loadEntrySnippet,
} from "./runtime";
import { markdownLink, withRaycastUtm } from "./links";
import {
  entryDetailMetadata,
  resourceAccessories,
  raycastEntryIcon,
  categoryIcon,
  useListLayout,
} from "./raycast-ui";
import {
  MCP_INSTALL_TARGETS,
  buildMcpInstallPlan,
  type McpInstallTargetId,
} from "./mcp-installer";

const cache = new Cache();
const SEARCH_PAGE_SIZE = 20;
const SERVER_SEARCH_UNAVAILABLE_MESSAGE =
  "Search is temporarily unavailable. Try again shortly.";
type RegistryCommandOptions = {
  fixedCategory?: string;
  searchPlaceholder?: string;
};

type ServerSearchState = {
  status: "idle" | "loading" | "ready" | "failed";
  query: string;
  category: string;
  filterKey: string;
  entries: RaycastEntry[];
  total: number;
  nextOffset: number | null;
  isLoading: boolean;
  error?: string;
};

type RegistrySearchFilters = {
  category?: string;
  platform?: string;
  installable?: "true" | "false";
  hasSafetyNotes?: "true" | "false";
  hasPrivacyNotes?: "true" | "false";
  downloadTrust?: "first-party" | "external" | "none";
  sourceStatus?: "available" | "missing";
};

type ResolvedRegistryFilter = {
  favorites: boolean;
  localCategory?: string;
  search: RegistrySearchFilters;
};

const advancedFilterOptions = [
  { value: "installable:true", title: "Installable" },
  { value: "source:available", title: "Source-backed" },
  { value: "platform:claude-code", title: "Claude Code" },
  { value: "trust:first-party", title: "First-party Packages" },
  { value: "trust:external", title: "External Packages" },
  { value: "safety:true", title: "Has Safety Notes" },
  { value: "privacy:true", title: "Has Privacy Notes" },
];

function getConfiguredFeed() {
  return {
    feedUrl: resolveConfiguredFeedUrl(getPreferenceValues<Preferences>()),
  };
}

function loadCachedFeed(feedUrl: string) {
  return loadCachedFeedFromRuntime(cache, feedUrl);
}

async function loadFavorites() {
  const raw = await LocalStorage.getItem<string>(FAVORITES_KEY);
  if (!raw) return new Set<string>();

  try {
    return new Set(parseFavoriteKeys(raw));
  } catch {
    await LocalStorage.removeItem(FAVORITES_KEY);
    return new Set<string>();
  }
}

async function persistFavorites(favorites: Set<string>) {
  await LocalStorage.setItem(FAVORITES_KEY, serializeFavoriteKeys(favorites));
}

function fixedCategoryOptions(category: string) {
  return [
    { value: "all", title: `All ${categoryLabel(category)}` },
    { value: "favorites", title: "Favorites" },
  ];
}

function resolveRegistryFilter(
  filter: string,
  fixedCategory?: string,
): ResolvedRegistryFilter {
  const resolved: ResolvedRegistryFilter = {
    favorites: filter === "favorites",
    localCategory: fixedCategory,
    search: {},
  };
  if (fixedCategory) resolved.search.category = fixedCategory;

  if (!fixedCategory && filter !== "all" && filter !== "favorites") {
    resolved.localCategory = filter.includes(":") ? undefined : filter;
    if (!filter.includes(":")) resolved.search.category = filter;
  }

  if (filter === "installable:true") resolved.search.installable = "true";
  if (filter === "source:available") resolved.search.sourceStatus = "available";
  if (filter === "platform:claude-code")
    resolved.search.platform = "claude-code";
  if (filter === "trust:first-party")
    resolved.search.downloadTrust = "first-party";
  if (filter === "trust:external") resolved.search.downloadTrust = "external";
  if (filter === "safety:true") resolved.search.hasSafetyNotes = "true";
  if (filter === "privacy:true") resolved.search.hasPrivacyNotes = "true";

  return resolved;
}

function registryFilterKey(filters: RegistrySearchFilters) {
  return [
    filters.category || "",
    filters.platform || "",
    filters.installable || "",
    filters.hasSafetyNotes || "",
    filters.hasPrivacyNotes || "",
    filters.downloadTrust || "",
    filters.sourceStatus || "",
  ].join("|");
}

function entryMatchesResolvedFilter(
  entry: RaycastEntry,
  resolved: ResolvedRegistryFilter,
  favorites: Set<string>,
) {
  if (resolved.favorites && !favorites.has(entryKey(entry))) return false;
  if (resolved.localCategory && entry.category !== resolved.localCategory) {
    return false;
  }
  if (
    resolved.search.platform &&
    !(entry.platformCompatibility || []).some((platform) =>
      platform.toLowerCase().includes(resolved.search.platform || ""),
    )
  ) {
    return false;
  }
  if (
    resolved.search.installable === "true" &&
    !entry.installable &&
    !entry.hasConfigSnippet &&
    !entry.hasInstallCommand
  ) {
    return false;
  }
  if (
    resolved.search.sourceStatus === "available" &&
    entry.trustSignals?.sourceStatus !== "available" &&
    !entry.repoUrl
  ) {
    return false;
  }
  if (
    resolved.search.downloadTrust &&
    entry.downloadTrust !== resolved.search.downloadTrust
  ) {
    return false;
  }
  if (
    resolved.search.hasSafetyNotes === "true" &&
    !entry.trustSignals?.hasSafetyNotes &&
    !entry.safetyNotes?.length
  ) {
    return false;
  }
  if (
    resolved.search.hasPrivacyNotes === "true" &&
    !entry.trustSignals?.hasPrivacyNotes &&
    !entry.privacyNotes?.length
  ) {
    return false;
  }
  return true;
}

function filterRegistryEntries(
  entries: RaycastEntry[],
  filter: string,
  favorites: Set<string>,
  fixedCategory?: string,
) {
  const resolved = resolveRegistryFilter(filter, fixedCategory);
  return entries.filter((entry) =>
    entryMatchesResolvedFilter(entry, resolved, favorites),
  );
}

function createEmptyServerSearchState(): ServerSearchState {
  return {
    status: "idle",
    query: "",
    category: "",
    filterKey: "",
    entries: [],
    total: 0,
    nextOffset: null,
    isLoading: false,
  };
}

export function createRegistryCommand(options: RegistryCommandOptions = {}) {
  return function RegistryCommand({
    launchContext,
  }: LaunchProps<{ launchContext: { key?: string; category?: string } }>) {
    const [selected, setSelected] = useState(launchContext?.key);
    const paging = useRef<AbortController | null>(null);
    const { details, toggle } = useListLayout();
    const [configuredFeed] = useState(getConfiguredFeed);
    const [{ entries }, setFeed] = useState(() =>
      loadCachedFeed(configuredFeed.feedUrl),
    );
    const [isLoading, setIsLoading] = useState(entries.length === 0);
    const [filter, setFilter] = useState(
      !options.fixedCategory && launchContext?.category === "mcp"
        ? "mcp"
        : "all",
    );
    const [favorites, setFavorites] = useState<Set<string>>(new Set());
    const [searchText, setSearchText] = useState("");
    const [serverSearch, setServerSearch] = useState<ServerSearchState>(
      createEmptyServerSearchState,
    );
    const entriesCountRef = useRef(entries.length);

    useEffect(() => {
      entriesCountRef.current = entries.length;
    }, [entries.length]);

    async function refreshEntries(showSuccess = false) {
      setIsLoading(true);
      try {
        const nextFeed = await fetchFreshFeed({
          cache,
          feedUrl: configuredFeed.feedUrl,
        });
        entriesCountRef.current = nextFeed.entries.length;
        setFeed(nextFeed);
        if (showSuccess) {
          const isCurrent = nextFeed.refreshStatus === "unchanged";
          const isStale = nextFeed.refreshStatus === "stale";
          await showToast({
            style: isStale ? Toast.Style.Failure : Toast.Style.Success,
            title: isStale
              ? "Could not check for feed updates"
              : isCurrent
                ? "HeyClaude feed already current"
                : "HeyClaude feed refreshed",
            message: isStale
              ? nextFeed.refreshWarning
              : `${nextFeed.entries.length} entries`,
          });
        }
      } catch (error) {
        if (entriesCountRef.current === 0) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could not load HeyClaude",
            message:
              error instanceof Error ? error.message : "Unknown feed error",
          });
        } else if (showSuccess) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could not refresh feed",
            message:
              error instanceof Error ? error.message : "Unknown feed error",
          });
        }
      } finally {
        setIsLoading(false);
      }
    }

    useEffect(() => {
      void refreshEntries(false);
      // Run only once on command open. Manual refresh is exposed as an action.
    }, []);

    useEffect(() => {
      let cancelled = false;

      async function initializeFavorites() {
        const loaded = await loadFavorites();
        if (!cancelled) setFavorites(loaded);
      }

      void initializeFavorites();
      return () => {
        cancelled = true;
      };
    }, []);

    const normalizedSearchText = searchText.trim();
    const resolvedFilter = useMemo(
      () => resolveRegistryFilter(filter, options.fixedCategory),
      [filter, options.fixedCategory],
    );
    const searchCategory = resolvedFilter.search.category || "";
    const searchFilterKey = registryFilterKey(resolvedFilter.search);
    const canUseServerSearch =
      normalizedSearchText.length > 0 && filter !== "favorites";

    useEffect(() => {
      paging.current?.abort();
      paging.current = null;
      if (!canUseServerSearch) {
        setServerSearch(createEmptyServerSearchState());
        return;
      }

      const request = new AbortController();
      let cancelled = false;
      const timeout = setTimeout(() => {
        setServerSearch((previous) => ({
          ...previous,
          status: "loading",
          query: normalizedSearchText,
          category: searchCategory,
          filterKey: searchFilterKey,
          entries: [],
          total: 0,
          nextOffset: null,
          isLoading: true,
          error: undefined,
        }));

        fetchRegistrySearch({
          query: normalizedSearchText,
          signal: request.signal,
          ...resolvedFilter.search,
          limit: SEARCH_PAGE_SIZE,
        })
          .then((result) => {
            if (cancelled) return;
            setServerSearch({
              status: "ready",
              query: normalizedSearchText,
              category: searchCategory,
              filterKey: searchFilterKey,
              entries: result.entries,
              total: result.total,
              nextOffset: result.nextOffset,
              isLoading: false,
            });
          })
          .catch((error) => {
            if (cancelled) return;
            setServerSearch({
              status: "failed",
              query: normalizedSearchText,
              category: searchCategory,
              filterKey: searchFilterKey,
              entries: [],
              total: 0,
              nextOffset: null,
              isLoading: false,
              error: error instanceof Error ? error.message : String(error),
            });
          });
      }, 300);

      return () => {
        cancelled = true;
        clearTimeout(timeout);
        request.abort();
        paging.current?.abort();
      };
    }, [
      canUseServerSearch,
      normalizedSearchText,
      resolvedFilter.search,
      searchCategory,
      searchFilterKey,
    ]);

    async function loadMoreSearchResults() {
      if (
        !canUseServerSearch ||
        serverSearch.isLoading ||
        paging.current ||
        serverSearch.status !== "ready" ||
        serverSearch.nextOffset === null
      ) {
        return;
      }

      const controller = new AbortController();
      paging.current = controller;
      const requestQuery = normalizedSearchText;
      const requestCategory = searchCategory;
      const requestFilterKey = searchFilterKey;
      const requestOffset = serverSearch.nextOffset;
      const isStaleResponse = (state: ServerSearchState) =>
        state.query !== requestQuery ||
        state.category !== requestCategory ||
        state.filterKey !== requestFilterKey;

      setServerSearch((previous) => ({
        ...previous,
        isLoading: true,
        error: undefined,
      }));
      try {
        const result = await fetchRegistrySearch({
          query: requestQuery,
          signal: controller.signal,
          ...resolvedFilter.search,
          limit: SEARCH_PAGE_SIZE,
          offset: requestOffset,
        });
        if (result.nextOffset !== null && result.nextOffset <= requestOffset)
          throw new Error("Invalid search page.");
        if (controller.signal.aborted) return;
        setServerSearch((previous) =>
          isStaleResponse(previous)
            ? previous
            : {
                ...previous,
                status: "ready",
                entries: appendSearchPage(previous.entries, result.entries),
                total: result.total,
                nextOffset: result.nextOffset,
                isLoading: false,
              },
        );
      } catch (error) {
        if (controller.signal.aborted) return;
        setServerSearch((previous) =>
          isStaleResponse(previous)
            ? previous
            : {
                ...previous,
                status: previous.entries.length > 0 ? "ready" : "failed",
                isLoading: false,
                error: error instanceof Error ? error.message : String(error),
              },
        );
        await showFailureToast(error, {
          title: "Could not load more results",
          message: "Retry from the action panel.",
        });
      } finally {
        if (paging.current === controller) paging.current = null;
      }
    }

    const categoryGroups = useMemo(() => {
      const categories = options.fixedCategory
        ? fixedCategoryOptions(options.fixedCategory)
        : sortedCategoryOptions(entries);
      const [all, favorites, ...rest] = categories;
      const group = (title: string, keys: string[]) => ({
        title,
        items: keys.flatMap((key) => rest.filter((item) => item.value === key)),
      });
      return [
        { title: "Library", items: [all, favorites] },
        group("Core resources", [
          "mcp",
          "skills",
          "hooks",
          "agents",
          "commands",
        ]),
        group("Claude Code", ["rules", "statuslines"]),
        group("Learn and explore", ["guides", "collections", "tools"]),
        { title: "Filters", items: advancedFilterOptions },
      ].filter((g) => g.items.length);
    }, [entries, options.fixedCategory]);
    const localEntries = useMemo(
      () =>
        filterRegistryEntries(
          entries,
          filter,
          favorites,
          options.fixedCategory,
        ),
      [entries, favorites, filter, options.fixedCategory],
    );
    const localSearchEntries = useMemo(
      () => filterEntriesBySearchText(localEntries, searchText),
      [localEntries, searchText],
    );
    const isCurrentServerSearch =
      canUseServerSearch &&
      serverSearch.query === normalizedSearchText &&
      serverSearch.category === searchCategory &&
      serverSearch.filterKey === searchFilterKey &&
      serverSearch.status === "ready";
    const displayedEntries = isCurrentServerSearch
      ? serverSearch.entries
      : localSearchEntries;
    const {
      data: rankedEntries,
      visitItem,
      resetRanking,
    } = useFrecencySorting(displayedEntries, {
      namespace: `registry:${options.fixedCategory || "all"}`,
      key: entryKey,
    });
    const visibleEntries = isCurrentServerSearch
      ? displayedEntries
      : rankedEntries;
    const visibleSections = isCurrentServerSearch
      ? [
          { title: "Best Matches", entries: visibleEntries.slice(0, 5) },
          { title: "More Matches", entries: visibleEntries.slice(5) },
        ].filter((section) => section.entries.length > 0)
      : [
          {
            title:
              filter === "favorites"
                ? "Favorites"
                : options.fixedCategory
                  ? categoryLabel(options.fixedCategory)
                  : "Entries",
            entries: visibleEntries,
          },
        ];

    async function copyFullAsset(entry: RaycastEntry) {
      try {
        const detail = await loadEntryDetail({
          entry,
          cache,
          feedUrl: configuredFeed.feedUrl,
        });
        await Clipboard.copy(detail.copyText || entry.copyText);
        await visitItem(entry);
        await showHUD(`Copied ${entry.title}`, {
          popToRootType: PopToRootType.Immediate,
        });
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not copy full asset",
          message: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    async function pasteFullAsset(entry: RaycastEntry) {
      try {
        const detail = await loadEntryDetail({
          entry,
          cache,
          feedUrl: configuredFeed.feedUrl,
        });
        await Clipboard.paste(detail.copyText || entry.copyText);
        await visitItem(entry);
        await showHUD(`Pasted ${entry.title}`, {
          popToRootType: PopToRootType.Immediate,
        });
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not paste full asset",
          message: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    async function copyInstallCommand(entry: RaycastEntry) {
      try {
        const installCommand = await loadEntrySnippet(
          { entry, cache, feedUrl: configuredFeed.feedUrl },
          "installCommand",
        );
        if (!installCommand.trim()) {
          throw new Error("No install command is available for this entry.");
        }
        await Clipboard.copy(installCommand);
        await visitItem(entry);
        await showHUD(`Copied ${entry.title} install command`, {
          popToRootType: PopToRootType.Immediate,
        });
      } catch (error) {
        await showFailureToast(error, {
          title: "Could not copy install command",
        });
      }
    }

    async function copyConfigSnippet(entry: RaycastEntry) {
      try {
        const configSnippet = await loadEntrySnippet(
          { entry, cache, feedUrl: configuredFeed.feedUrl },
          "configSnippet",
        );
        if (!configSnippet.trim()) {
          throw new Error("No config snippet is available for this entry.");
        }
        await Clipboard.copy(configSnippet);
        await visitItem(entry);
        await showHUD(`Copied ${entry.title} config`, {
          popToRootType: PopToRootType.Immediate,
        });
      } catch (error) {
        await showFailureToast(error, { title: "Could not copy config" });
      }
    }

    async function copyLlmsUrl(entry: RaycastEntry) {
      try {
        const detail = await loadEntryDetail({
          entry,
          cache,
          feedUrl: configuredFeed.feedUrl,
        });
        const llmsUrl = (detail.llmsUrl || "").trim();
        if (!llmsUrl) {
          throw new Error("No LLM context URL is available for this entry.");
        }
        await Clipboard.copy(absoluteDataUrl(llmsUrl, configuredFeed.feedUrl));
        await visitItem(entry);
        await showHUD(`Copied ${entry.title} LLM context URL`, {
          popToRootType: PopToRootType.Immediate,
        });
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not copy LLM context URL",
          message: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    async function copyTargetConfig(
      entry: RaycastEntry,
      targetId: McpInstallTargetId,
    ) {
      const target = MCP_INSTALL_TARGETS.find(({ id }) => id === targetId);
      if (!target) return;
      try {
        const detail = await loadEntryDetail({
          entry,
          cache,
          feedUrl: configuredFeed.feedUrl,
        });
        const plan = buildMcpInstallPlan(targetId, entry, detail);
        await Clipboard.copy(plan.configJson);
        await visitItem(entry);
        await showHUD(`Copied ${target.label} config for ${entry.title}`, {
          popToRootType: PopToRootType.Immediate,
        });
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: `Could not copy ${target.label} config`,
          message: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    async function toggleFavorite(entry: RaycastEntry) {
      const key = entryKey(entry);
      const next = new Set(favorites);
      const isFavorite = next.has(key);

      if (isFavorite) {
        next.delete(key);
      } else {
        next.add(key);
      }

      setFavorites(next);
      await persistFavorites(next);
      await visitItem(entry);
      await showToast({
        style: Toast.Style.Success,
        title: isFavorite ? "Removed favorite" : "Added favorite",
        message: entry.title,
      });
    }

    const emptyTitle =
      filter === "favorites"
        ? "No favorites yet"
        : serverSearch.error && canUseServerSearch
          ? "Showing cached matches"
          : options.fixedCategory
            ? `No ${categoryLabel(options.fixedCategory).toLowerCase()} found`
            : "No entries found";
    const emptyDescription =
      filter === "favorites"
        ? "Add favorites from any category to keep them here."
        : serverSearch.error && canUseServerSearch
          ? SERVER_SEARCH_UNAVAILABLE_MESSAGE
          : "Try another query or filter.";

    return (
      <List
        isLoading={isLoading || serverSearch.isLoading}
        isShowingDetail={details}
        selectedItemId={selected}
        onSelectionChange={(id) => {
          if (id) setSelected(id);
        }}
        pagination={
          isCurrentServerSearch
            ? {
                pageSize: SEARCH_PAGE_SIZE,
                hasMore:
                  serverSearch.nextOffset !== null &&
                  !serverSearch.isLoading &&
                  !serverSearch.error,
                onLoadMore: () => void loadMoreSearchResults(),
              }
            : undefined
        }
        filtering={false}
        throttle
        searchText={searchText}
        onSearchTextChange={setSearchText}
        searchBarPlaceholder={
          options.searchPlaceholder ||
          "Search Claude agents, MCP servers, skills, hooks..."
        }
        searchBarAccessory={
          <List.Dropdown
            tooltip="Filter entries"
            value={filter}
            onChange={setFilter}
          >
            {categoryGroups.map((group) => (
              <List.Dropdown.Section key={group.title} title={group.title}>
                {group.items.map((option) => (
                  <List.Dropdown.Item
                    key={option.value}
                    icon={
                      group.title === "Filters" || group.title === "Library"
                        ? undefined
                        : categoryIcon(option.value)
                    }
                    value={option.value}
                    title={option.title}
                  />
                ))}
              </List.Dropdown.Section>
            ))}
          </List.Dropdown>
        }
      >
        {visibleSections.map((section) => (
          <List.Section
            key={section.title}
            title={section.title}
            subtitle={
              section === visibleSections[0]
                ? String(
                    isCurrentServerSearch
                      ? serverSearch.total
                      : visibleEntries.length,
                  )
                : undefined
            }
          >
            {section.entries.map((entry) => {
              const isFavorite = favorites.has(entryKey(entry));
              const hasInstallCommand = entryHasInstallCommand(entry);
              const hasConfig = entryHasConfigSnippet(entry);
              const installTargets =
                entry.category === "mcp"
                  ? MCP_INSTALL_TARGETS.filter((target) =>
                      entry.mcpInstallTargets?.includes(target.id),
                    )
                  : [];
              const canInstallMcp = installTargets.length > 0;
              const sourceUrl = entry.repoUrl;
              const webUrl = withRaycastUtm(entry.webUrl, "registry-entry");

              return (
                <List.Item
                  id={entryKey(entry)}
                  key={entryKey(entry)}
                  title={{ value: previewTitle(entry), tooltip: entry.title }}
                  subtitle={details ? undefined : categoryLabel(entry.category)}
                  keywords={[
                    entry.title,
                    entry.category,
                    categoryLabel(entry.category),
                    entry.brandName || "",
                    entry.brandDomain || "",
                    ...(entry.searchReasons || []),
                    ...entry.tags,
                  ].filter(Boolean)}
                  icon={raycastEntryIcon(entry, configuredFeed.feedUrl)}
                  accessories={
                    details ? undefined : resourceAccessories(entry, isFavorite)
                  }
                  detail={
                    details && (
                      <List.Item.Detail
                        markdown={entryOverview(entry)}
                        metadata={entryDetailMetadata(entry, isFavorite)}
                      />
                    )
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Use">
                        <InstallActions
                          entry={entry}
                          cache={cache}
                          feedUrl={configuredFeed.feedUrl}
                          onVisit={() => visitItem(entry)}
                        />
                        <Action
                          title="Copy Full Asset"
                          icon={Icon.Clipboard}
                          shortcut={{ modifiers: ["cmd"], key: "c" }}
                          onAction={() => void copyFullAsset(entry)}
                        />
                        <Action
                          title="Paste Full Asset"
                          icon={Icon.TextCursor}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
                          onAction={() => void pasteFullAsset(entry)}
                        />
                        {hasInstallCommand ? (
                          <Action
                            title="Copy Install Command"
                            icon={Icon.Terminal}
                            shortcut={{ modifiers: ["cmd"], key: "i" }}
                            onAction={() => void copyInstallCommand(entry)}
                          />
                        ) : null}
                        {hasConfig ? (
                          <Action
                            title="Copy Config"
                            icon={Icon.Code}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                            onAction={() => void copyConfigSnippet(entry)}
                          />
                        ) : null}
                        {canInstallMcp ? (
                          <ActionPanel.Submenu
                            title="Copy MCP Config for…"
                            icon={Icon.Code}
                          >
                            {installTargets.map((target) => (
                              <Action
                                key={target.id}
                                title={target.label}
                                onAction={() =>
                                  void copyTargetConfig(entry, target.id)
                                }
                              />
                            ))}
                          </ActionPanel.Submenu>
                        ) : null}
                        <Action.OpenInBrowser
                          title="Open on HeyClaude"
                          url={webUrl}
                          shortcut={Keyboard.Shortcut.Common.Open}
                          onOpen={() => void visitItem(entry)}
                        />
                        {entry.documentationUrl ? (
                          <Action.OpenInBrowser
                            title="Open Documentation"
                            url={entry.documentationUrl}
                            onOpen={() => void visitItem(entry)}
                          />
                        ) : null}
                        {sourceUrl ? (
                          <Action.OpenInBrowser
                            title="Open Source"
                            url={sourceUrl}
                            onOpen={() => void visitItem(entry)}
                          />
                        ) : null}
                      </ActionPanel.Section>
                      <ActionPanel.Submenu title="Share…" icon={Icon.Link}>
                        <Action.CopyToClipboard
                          title="Copy Canonical URL"
                          content={entry.webUrl}
                          onCopy={() => void visitItem(entry)}
                        />
                        <Action.CopyToClipboard
                          title="Copy Markdown Link"
                          content={markdownLink(entry.title, entry.webUrl)}
                          onCopy={() => void visitItem(entry)}
                        />
                        <Action.CopyToClipboard
                          title="Copy Summary"
                          content={buildEntrySummary(entry)}
                          onCopy={() => void visitItem(entry)}
                        />
                        <Action
                          title="Copy LLM Context URL"
                          icon={Icon.Snippets}
                          onAction={() => void copyLlmsUrl(entry)}
                        />
                        {entry.brandDomain ? (
                          <Action.CopyToClipboard
                            title="Copy Brand Domain"
                            content={entry.brandDomain}
                            onCopy={() => void visitItem(entry)}
                          />
                        ) : null}
                      </ActionPanel.Submenu>
                      <ActionPanel.Submenu title="Create…" icon={Icon.Plus}>
                        <Action.CreateQuicklink
                          title="Create Entry Quicklink"
                          quicklink={{
                            name: `HeyClaude: ${entry.title}`,
                            link: webUrl,
                            icon: Icon.Link,
                          }}
                        />
                        <Action.CreateQuicklink
                          title="Create Category Quicklink"
                          quicklink={{
                            name: `HeyClaude ${categoryLabel(entry.category)}`,
                            link: withRaycastUtm(
                              `https://heyclau.de/${entry.category}`,
                              "category-quicklink",
                            ),
                            icon: categoryIcon(entry.category).source,
                          }}
                        />
                        {hasInstallCommand ? (
                          <CreateInstallSnippetAction
                            entry={entry}
                            cache={cache}
                            feedUrl={configuredFeed.feedUrl}
                            onVisit={() => visitItem(entry)}
                          />
                        ) : null}
                        {hasConfig ? (
                          <CreateConfigSnippetAction
                            entry={entry}
                            cache={cache}
                            feedUrl={configuredFeed.feedUrl}
                            onVisit={() => visitItem(entry)}
                          />
                        ) : null}
                      </ActionPanel.Submenu>
                      <ActionPanel.Section title="Save">
                        {toggle}
                        <Action
                          title={
                            isFavorite ? "Remove Favorite" : "Add Favorite"
                          }
                          icon={isFavorite ? Icon.StarDisabled : Icon.Star}
                          shortcut={Keyboard.Shortcut.Common.Pin}
                          onAction={() => void toggleFavorite(entry)}
                        />
                        <Action
                          title="Reset Ranking"
                          icon={Icon.ArrowCounterClockwise}
                          onAction={() => void resetRanking(entry)}
                        />
                      </ActionPanel.Section>
                      <ActionPanel.Submenu
                        title="Contribute…"
                        icon={Icon.Pencil}
                      >
                        <Action.Push
                          title="Submit New Content"
                          icon={Icon.Plus}
                          target={<SubmitContent />}
                        />
                        <Action.Push
                          title="Get Involved with HeyClaude"
                          icon={Icon.Person}
                          target={<GetInvolved />}
                        />
                        <Action.OpenInBrowser
                          title="Submit Similar Entry"
                          url={buildContributeEntryUrl({
                            category: entry.category,
                            brandName: entry.brandName,
                            brandDomain: entry.brandDomain,
                            tags: entry.tags,
                          })}
                          icon={Icon.Plus}
                        />
                        <Action.OpenInBrowser
                          title="Suggest Change"
                          url={buildSuggestChangeUrl(entry)}
                          icon={Icon.Pencil}
                        />
                        <Action.OpenInBrowser
                          title="Claim or Update Listing"
                          url={withRaycastUtm(
                            `https://heyclau.de/claim?category=${encodeURIComponent(entry.category)}&slug=${encodeURIComponent(entry.slug)}`,
                            "entry-claim",
                          )}
                          icon={Icon.Person}
                        />
                      </ActionPanel.Submenu>
                      <ActionPanel.Section title="Refresh">
                        {isCurrentServerSearch &&
                        serverSearch.nextOffset !== null ? (
                          <Action
                            title={
                              serverSearch.error
                                ? "Retry Loading Results"
                                : "Load More Search Results"
                            }
                            icon={Icon.Plus}
                            onAction={() => void loadMoreSearchResults()}
                          />
                        ) : null}
                        <Action
                          title="Refresh Feed"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={() => void refreshEntries(true)}
                        />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ))}
        {!isLoading &&
        !serverSearch.isLoading &&
        displayedEntries.length === 0 ? (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title={emptyTitle}
            description={emptyDescription}
            actions={
              <ActionPanel>
                <Action
                  title="Refresh Feed"
                  icon={Icon.ArrowClockwise}
                  onAction={() => void refreshEntries(true)}
                />
                <Action.Push
                  title="Submit New Content"
                  icon={Icon.Plus}
                  target={<SubmitContent />}
                />
                <Action.Push
                  title="Get Involved with HeyClaude"
                  icon={Icon.Person}
                  target={<GetInvolved />}
                />
              </ActionPanel>
            }
          />
        ) : null}
      </List>
    );
  };
}
