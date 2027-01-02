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
  PopToRootType,
  Toast,
  getPreferenceValues,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  FAVORITES_KEY,
  attachDiscoveryEntries,
  buildContributeEntryUrl,
  buildEntrySummary,
  buildSuggestChangeUrl,
  categoryLabel,
  entryHasConfigSnippet,
  entryHasInstallCommand,
  entryKey,
  filterDiscoveryEntries,
  parseFavoriteKeys,
  resolveConfiguredFeedUrl,
  serializeFavoriteKeys,
  sortedCategoryOptions,
  type RaycastDiscoveryEntry,
} from "./feed";
import {
  CreateConfigSnippetAction,
  CreateInstallSnippetAction,
} from "./create-snippet-actions";
import {
  fetchFreshFeed,
  fetchFreshRecentUpdates,
  fetchFreshTrending,
  loadCachedFeed as loadCachedFeedFromRuntime,
  loadCachedRecentUpdates,
  loadCachedTrending,
  loadEntryDetail,
  loadEntrySnippet,
} from "./runtime";
import { markdownLink, withRaycastUtm } from "./links";
import {
  entryDetailMetadata,
  resourceAccessories,
  raycastEntryIcon,
  useListLayout,
} from "./raycast-ui";

const cache = new Cache();

type DiscoveryCommandOptions = {
  kind: "trending" | "recent";
  title: string;
  emptyTitle: string;
  emptyDescription: string;
  searchPlaceholder: string;
};

function getConfiguredFeed() {
  return {
    feedUrl: resolveConfiguredFeedUrl(getPreferenceValues<Preferences>()),
  };
}

function loadCachedFeed(feedUrl: string) {
  return loadCachedFeedFromRuntime(cache, feedUrl);
}

function loadCachedDiscovery(
  kind: DiscoveryCommandOptions["kind"],
  feedUrl: string,
) {
  return kind === "trending"
    ? loadCachedTrending(cache, feedUrl)
    : loadCachedRecentUpdates(cache, feedUrl);
}

async function fetchFreshDiscovery(
  kind: DiscoveryCommandOptions["kind"],
  feedUrl: string,
) {
  return kind === "trending"
    ? fetchFreshTrending({ cache, feedUrl })
    : fetchFreshRecentUpdates({ cache, feedUrl });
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

function updateKindLabel(value?: string) {
  switch (value) {
    case "added":
      return "Added";
    case "updated":
      return "Updated";
    case "removed":
      return "Removed";
    case "upstream_update":
      return "Upstream update";
    default:
      return "Update";
  }
}

function reasonLabel(value: string) {
  return value
    .split("_")
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(" ");
}

function buildDiscoverySummary(entry: RaycastDiscoveryEntry) {
  const reasons = entry.discovery.reasons.map(reasonLabel).join(", ");
  return [
    buildEntrySummary(entry),
    reasons ? `Reasons: ${reasons}` : "",
    entry.discovery.updatedAt ? `Updated: ${entry.discovery.updatedAt}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function favoriteFilterOptions(entries: RaycastDiscoveryEntry[]) {
  return sortedCategoryOptions(entries);
}

export function createDiscoveryCommand(options: DiscoveryCommandOptions) {
  return function DiscoveryCommand({
    onSourceChange,
  }: {
    onSourceChange?: (source: DiscoveryCommandOptions["kind"]) => void;
  } = {}) {
    const { details, toggle } = useListLayout();
    const [configuredFeed] = useState(getConfiguredFeed);
    const [feed, setFeed] = useState(() =>
      loadCachedFeed(configuredFeed.feedUrl),
    );
    const [discovery, setDiscovery] = useState(() =>
      loadCachedDiscovery(options.kind, configuredFeed.feedUrl),
    );
    const { entries } = feed;
    const references = discovery.entries;

    const [isLoading, setIsLoading] = useState(
      entries.length === 0 || references.length === 0,
    );
    const [filter, setFilter] = useState("all");
    const [favorites, setFavorites] = useState<Set<string>>(new Set());
    const entriesCountRef = useRef(entries.length);

    useEffect(() => {
      entriesCountRef.current = entries.length;
    }, [entries.length]);

    async function refreshEntries(showSuccess = false) {
      setIsLoading(true);
      try {
        const [nextFeed, nextDiscovery] = await Promise.all([
          fetchFreshFeed({ cache, feedUrl: configuredFeed.feedUrl }),
          fetchFreshDiscovery(options.kind, configuredFeed.feedUrl),
        ]);
        entriesCountRef.current = nextFeed.entries.length;
        setFeed(nextFeed);
        setDiscovery(nextDiscovery);

        if (showSuccess) {
          const stale =
            nextFeed.refreshStatus === "stale" ||
            nextDiscovery.refreshStatus === "stale";
          await showToast({
            style: stale ? Toast.Style.Failure : Toast.Style.Success,
            title: stale
              ? `Could not fully refresh ${options.title}`
              : `${options.title} refreshed`,
            message: stale
              ? nextFeed.refreshWarning || nextDiscovery.refreshWarning
              : `${nextDiscovery.entries.length} entries`,
          });
        }
      } catch (error) {
        if (entriesCountRef.current === 0 || showSuccess) {
          await showToast({
            style: Toast.Style.Failure,
            title: showSuccess
              ? `Could not refresh ${options.title}`
              : `Could not load ${options.title}`,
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

    const discoveryEntries = useMemo(
      () =>
        attachDiscoveryEntries(entries, references, {
          fallbackForRemoved: options.kind === "recent",
        }),
      [entries, references],
    );
    const categoryOptions = useMemo(
      () => favoriteFilterOptions(discoveryEntries),
      [discoveryEntries],
    );
    const displayedEntries = useMemo(
      () => filterDiscoveryEntries(discoveryEntries, filter, favorites),
      [discoveryEntries, favorites, filter],
    );

    async function copyFullAsset(entry: RaycastDiscoveryEntry) {
      try {
        const detail = await loadEntryDetail({
          entry,
          cache,
          feedUrl: configuredFeed.feedUrl,
        });
        await Clipboard.copy(detail.copyText || entry.copyText);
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

    async function pasteFullAsset(entry: RaycastDiscoveryEntry) {
      try {
        const detail = await loadEntryDetail({
          entry,
          cache,
          feedUrl: configuredFeed.feedUrl,
        });
        await Clipboard.paste(detail.copyText || entry.copyText);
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

    async function copyInstallCommand(entry: RaycastDiscoveryEntry) {
      try {
        const installCommand = await loadEntrySnippet(
          { entry, cache, feedUrl: configuredFeed.feedUrl },
          "installCommand",
        );
        if (!installCommand.trim()) {
          throw new Error("No install command is available for this entry.");
        }
        await Clipboard.copy(installCommand);
        await showHUD(`Copied ${entry.title} install command`, {
          popToRootType: PopToRootType.Immediate,
        });
      } catch (error) {
        await showFailureToast(error, {
          title: "Could not copy install command",
        });
      }
    }

    async function copyConfigSnippet(entry: RaycastDiscoveryEntry) {
      try {
        const configSnippet = await loadEntrySnippet(
          { entry, cache, feedUrl: configuredFeed.feedUrl },
          "configSnippet",
        );
        if (!configSnippet.trim()) {
          throw new Error("No config snippet is available for this entry.");
        }
        await Clipboard.copy(configSnippet);
        await showHUD(`Copied ${entry.title} config`, {
          popToRootType: PopToRootType.Immediate,
        });
      } catch (error) {
        await showFailureToast(error, { title: "Could not copy config" });
      }
    }

    async function toggleFavorite(entry: RaycastDiscoveryEntry) {
      const key = entryKey(entry);
      const next = new Set(favorites);
      const isFavorite = next.has(key);

      if (isFavorite) next.delete(key);
      else next.add(key);

      setFavorites(next);
      await persistFavorites(next);
      await showToast({
        style: Toast.Style.Success,
        title: isFavorite ? "Removed favorite" : "Added favorite",
        message: entry.title,
      });
    }

    const emptyTitle =
      filter === "favorites" ? "No favorites yet" : options.emptyTitle;
    const emptyDescription =
      filter === "favorites"
        ? "Add favorites from any registry command to keep them here."
        : options.emptyDescription;

    return (
      <List
        isLoading={isLoading}
        isShowingDetail={details}
        searchBarPlaceholder={options.searchPlaceholder}
        searchBarAccessory={
          <List.Dropdown
            tooltip="Filter entries"
            value={filter}
            onChange={(value) => {
              if (value === "source:recent" || value === "source:trending") {
                onSourceChange?.(
                  value === "source:recent" ? "recent" : "trending",
                );
              } else setFilter(value);
            }}
          >
            {onSourceChange ? (
              <List.Dropdown.Section title="Discover">
                <List.Dropdown.Item
                  value={
                    options.kind === "recent"
                      ? "source:trending"
                      : "source:recent"
                  }
                  title={
                    options.kind === "recent"
                      ? "Show Trending"
                      : "Show Recent Updates"
                  }
                  icon={options.kind === "recent" ? Icon.BarChart : Icon.Clock}
                />
              </List.Dropdown.Section>
            ) : null}
            <List.Dropdown.Section title={options.title}>
              {categoryOptions.map((option) => (
                <List.Dropdown.Item
                  key={option.value}
                  value={option.value}
                  title={option.value === "all" ? options.title : option.title}
                />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        }
      >
        {displayedEntries.map((entry) => {
          const isFavorite = favorites.has(entryKey(entry));
          const hasInstallCommand = entryHasInstallCommand(entry);
          const hasConfig = entryHasConfigSnippet(entry);
          const webUrl = withRaycastUtm(entry.webUrl, options.kind);

          return (
            <List.Item
              key={`${options.kind}:${entryKey(entry)}`}
              title={{ value: previewTitle(entry), tooltip: entry.title }}
              subtitle={details ? undefined : categoryLabel(entry.category)}
              keywords={[
                entry.title,
                entry.category,
                categoryLabel(entry.category),
                entry.brandName || "",
                entry.brandDomain || "",
                entry.discovery.updateKind || "",
                ...entry.discovery.reasons,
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
                    metadata={entryDetailMetadata(
                      entry,
                      isFavorite,
                      options.kind === "trending"
                        ? reasonLabel(entry.discovery.reasons[0] || "trending")
                        : [
                            updateKindLabel(entry.discovery.updateKind),
                            entry.discovery.updatedAt?.slice(0, 10),
                          ]
                            .filter(Boolean)
                            .join(" · "),
                    )}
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
                      onVisit={() => undefined}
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
                    <Action.OpenInBrowser
                      title="Open on HeyClaude"
                      url={webUrl}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                    {entry.documentationUrl ? (
                      <Action.OpenInBrowser
                        title="Open Documentation"
                        url={entry.documentationUrl}
                      />
                    ) : null}
                    {entry.repoUrl ? (
                      <Action.OpenInBrowser
                        title="Open Source"
                        url={entry.repoUrl}
                      />
                    ) : null}
                  </ActionPanel.Section>
                  <ActionPanel.Submenu title="Share…" icon={Icon.Link}>
                    <Action.CopyToClipboard
                      title="Copy Discovery Summary"
                      content={buildDiscoverySummary(entry)}
                    />
                    <Action.CopyToClipboard
                      title="Copy Canonical URL"
                      content={entry.webUrl}
                    />
                    <Action.CopyToClipboard
                      title="Copy Markdown Link"
                      content={markdownLink(entry.title, entry.webUrl)}
                    />
                    {entry.brandDomain ? (
                      <Action.CopyToClipboard
                        title="Copy Brand Domain"
                        content={entry.brandDomain}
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
                    {hasInstallCommand ? (
                      <CreateInstallSnippetAction
                        entry={entry}
                        cache={cache}
                        feedUrl={configuredFeed.feedUrl}
                      />
                    ) : null}
                    {hasConfig ? (
                      <CreateConfigSnippetAction
                        entry={entry}
                        cache={cache}
                        feedUrl={configuredFeed.feedUrl}
                      />
                    ) : null}
                  </ActionPanel.Submenu>
                  <ActionPanel.Section title="Save">
                    {toggle}
                    <Action
                      title={isFavorite ? "Remove Favorite" : "Add Favorite"}
                      icon={isFavorite ? Icon.StarDisabled : Icon.Star}
                      shortcut={Keyboard.Shortcut.Common.Pin}
                      onAction={() => void toggleFavorite(entry)}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Submenu title="Contribute…" icon={Icon.Pencil}>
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
                  </ActionPanel.Submenu>
                  <ActionPanel.Section title="Refresh">
                    <Action
                      title={`Refresh ${options.title}`}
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
        {!isLoading && displayedEntries.length === 0 ? (
          <List.EmptyView
            icon={options.kind === "trending" ? Icon.BarChart : Icon.Clock}
            title={emptyTitle}
            description={emptyDescription}
            actions={
              <ActionPanel>
                <Action
                  title={`Refresh ${options.title}`}
                  icon={Icon.ArrowClockwise}
                  onAction={() => void refreshEntries(true)}
                />
              </ActionPanel>
            }
          />
        ) : null}
      </List>
    );
  };
}
