import { Action, ActionPanel, Color, Grid, Icon, useNavigation } from "@raycast/api";
import { useGridZoom } from "@muhammadrizo-y/raycast-toolkit/hooks";
import { countOf, getErrorMessage } from "@chrismessina/raycast-kit";
import { useCachedState } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PaletteActions } from "./components/palette-actions";
import { PaletteDetail } from "./components/palette-detail";
import { useDebouncedValue } from "./hooks/use-debounced-value";
import { usePaletteFeed } from "./hooks/use-palette-feed";
import { usePaletteImages } from "./hooks/use-palette-image";
import { useResolvedBlocks } from "./hooks/use-resolved-blocks";
import { getBlockCatalog, isSortOption, PAGE_SIZE, SORT_OPTIONS, type SortOption } from "./utils/api";
import { blockListText, getPaletteBlocks, humanizeBlock } from "./utils/blocks";
import { shortenTimeAgo } from "./utils/format";
import { getPaletteImageKey } from "./utils/palette-image";

const SEARCH_DEBOUNCE_MS = 250;
const SORT_CACHE_KEY = "sort-order";
const BLOCKPALETTES_URL = "https://www.blockpalettes.com/palettes";

const SORT_ICONS: Record<SortOption, Icon> = {
  recent: Icon.Clock,
  popular: Icon.Heart,
  trending: Icon.LineChart,
  oldest: Icon.Calendar,
};

function SortDropdown({ sort, onChange }: { sort: SortOption; onChange: (value: string) => void }) {
  return (
    <Grid.Dropdown tooltip="Sort Palettes" value={sort} onChange={onChange}>
      {SORT_OPTIONS.map((option) => (
        <Grid.Dropdown.Item
          key={option.value}
          value={option.value}
          title={option.label}
          icon={SORT_ICONS[option.value]}
        />
      ))}
    </Grid.Dropdown>
  );
}

export default function SearchPalettesCommand() {
  const { push } = useNavigation();
  const [searchText, setSearchText] = useState("");
  const debouncedQuery = useDebouncedValue(searchText.trim(), SEARCH_DEBOUNCE_MS);
  const [cachedSort, setCachedSort] = useCachedState<string>(SORT_CACHE_KEY, "recent");
  const sort: SortOption = isSortOption(cachedSort) ? cachedSort : "recent";
  const zoom = useGridZoom({ default: 4, cache: "grid-zoom", min: 2, max: 6 });

  // Warm the block catalog in the background so the first search resolves without waiting for it.
  useEffect(() => {
    void getBlockCatalog().catch((error: unknown) => console.error("Failed to prefetch the block catalog", error));
  }, []);

  const {
    query: resolvedQuery,
    blocks,
    color,
    isResolving,
    error: resolveError,
    retry: retryResolve,
  } = useResolvedBlocks(debouncedQuery);
  const feed = usePaletteFeed({ sort, query: resolvedQuery, blocks, color });

  const palettes = feed.palettes;
  const paletteBlocks = useMemo(() => palettes.map((palette) => getPaletteBlocks(palette)), [palettes]);
  const paletteImages = usePaletteImages(paletteBlocks);

  const searchByBlock = useCallback((block: string) => {
    setSearchText(humanizeBlock(block));
  }, []);
  const clearSearch = useCallback(() => setSearchText(""), []);

  const isTyping = searchText.trim() !== debouncedQuery;
  const isLoading = feed.isLoading || feed.isLoadingMore || isResolving || isTyping;
  const isFiltering = resolvedQuery.length > 0;
  const hasNoMatchingBlocks = isFiltering && !color && blocks.length === 0 && !resolveError;

  let emptyView: ReactNode = null;
  if (resolveError) {
    emptyView = (
      <Grid.EmptyView
        icon={Icon.Warning}
        title="Couldn't Search Blocks"
        description={getErrorMessage(resolveError)}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retryResolve} />
            <Action.OpenInBrowser title="Open Block Palettes" url={BLOCKPALETTES_URL} />
          </ActionPanel>
        }
      />
    );
  } else if (hasNoMatchingBlocks) {
    emptyView = (
      <Grid.EmptyView
        icon={Icon.MagnifyingGlass}
        title={`No Blocks Match "${resolvedQuery}"`}
        description='Try a block name like "cherry", "planks", "stone bricks" or "stripped oak log".'
        actions={
          <ActionPanel>
            <Action title="Clear Search" icon={Icon.Xmark} onAction={clearSearch} />
          </ActionPanel>
        }
      />
    );
  } else if (feed.error) {
    emptyView = (
      <Grid.EmptyView
        icon={Icon.Warning}
        title="Couldn't Load Palettes"
        description={getErrorMessage(feed.error)}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={feed.reload} />
            <Action.OpenInBrowser title="Open Block Palettes" url={BLOCKPALETTES_URL} />
          </ActionPanel>
        }
      />
    );
  } else if (!isLoading && palettes.length === 0) {
    emptyView = (
      <Grid.EmptyView
        icon={Icon.Image}
        title="No Palettes Found"
        description={isFiltering ? "Try a different block name, color or sort order." : "Try refreshing the palettes."}
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={feed.reload} />
            {isFiltering ? <Action title="Clear Search" icon={Icon.Xmark} onAction={clearSearch} /> : null}
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Grid
      aspectRatio="3/2"
      columns={zoom.columns}
      filtering={false}
      isLoading={isLoading}
      searchBarPlaceholder="Search by block or color"
      searchBarAccessory={<SortDropdown sort={sort} onChange={setCachedSort} />}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: feed.hasMore && !hasNoMatchingBlocks && !feed.error,
        onLoadMore: feed.loadMore,
      }}
    >
      {emptyView}
      {resolveError
        ? null
        : palettes.map((palette) => {
            const paletteBlockNames = getPaletteBlocks(palette);
            const imagePath = paletteImages[getPaletteImageKey(paletteBlockNames)];
            return (
              <Grid.Item
                key={palette.id}
                id={String(palette.id)}
                content={
                  imagePath ? { value: imagePath, tooltip: blockListText(palette) } : { color: Color.SecondaryText }
                }
                title={`#${palette.id}`}
                subtitle={`${shortenTimeAgo(palette.time_ago)} · ${countOf(palette.likes, "like")}`}
                accessory={palette.featured ? { icon: Icon.Star, tooltip: "Featured palette" } : undefined}
                actions={
                  <PaletteActions
                    palette={palette}
                    imagePath={imagePath}
                    zoom={zoom}
                    onViewPalette={() => push(<PaletteDetail palette={palette} onSearchBlock={searchByBlock} />)}
                    onSearchBlock={searchByBlock}
                    onReload={feed.reload}
                  />
                }
              />
            );
          })}
    </Grid>
  );
}
