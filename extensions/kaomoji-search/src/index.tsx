import { List, getPreferenceValues, Grid, Icon } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useState, useMemo } from "react";
import { useKaomojiUsage } from "./hooks/useKaomojiUsage";
import { useFavoriteKaomoji } from "./hooks/useFavoriteKaomoji";
import { KaomojiActions } from "./components/KaomojiActions";
import { KaomojiListItem } from "./components/KaomojiListItem";
import { KaomojiGridItem } from "./components/KaomojiGridItem";
import { browse, categories, search } from "./utils/search";
import { SearchResult } from "./types";

const DEFAULT_COLUMNS = 5;
// Rendering thousands of items at once blows Raycast's memory limit, so they load a page at a time.
const PAGE_SIZE = 150;

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const [category, setCategory] = useState("");
  const [pages, setPages] = useState(1);
  const [columns, setColumns] = useCachedState("columns", DEFAULT_COLUMNS);
  const { displayMode, primaryAction } = getPreferenceValues<Preferences>();
  const isGrid = displayMode === "grid";

  const { frequentlyUsed, addKaomoji, resetRanking, rank } = useKaomojiUsage();
  const { favoriteKaomojis, toggleFavorite, isFavorite } = useFavoriteKaomoji();

  const isSearching = searchText.trim().length > 0;
  const items = useMemo(() => {
    if (isSearching) {
      // Ranked like Emoji Search: pinned first, then most used, then the original order.
      const score = (kaomoji: SearchResult) => (isFavorite(kaomoji) ? Number.MAX_VALUE : rank(kaomoji));
      return search(searchText, category)
        .sort((a, b) => score(b) - score(a))
        .map((result) => ({ result, section: "Results" }));
    }

    return [
      ...favoriteKaomojis.map((result) => ({ result, section: "Pinned Favorites" })),
      ...frequentlyUsed
        .filter((result) => !isFavorite(result))
        .slice(0, isGrid ? columns * 2 : 8)
        .map((result) => ({ result, section: "Frequently Used" })),
      ...browse(category).map((result) => ({ result, section: result.category })),
    ];
  }, [searchText, category, favoriteKaomojis, frequentlyUsed, isFavorite, rank, isGrid, columns]);

  const sections = useMemo(() => {
    const grouped = new Map<string, SearchResult[]>();
    for (const { result, section } of items.slice(0, pages * PAGE_SIZE)) {
      if (!grouped.has(section)) grouped.set(section, []);
      grouped.get(section)?.push(result);
    }
    return [...grouped];
  }, [items, pages]);

  const sectionSizes = useMemo(() => {
    const sizes = new Map<string, number>();
    for (const { section } of items) sizes.set(section, (sizes.get(section) ?? 0) + 1);
    return sizes;
  }, [items]);

  const zoom = (direction: "in" | "out" | "reset") =>
    setColumns((c) =>
      direction === "in" ? Math.max(3, c - 1) : direction === "out" ? Math.min(8, c + 1) : DEFAULT_COLUMNS,
    );

  const ListComponent = isGrid ? Grid : List;
  const ItemComponent = isGrid ? KaomojiGridItem : KaomojiListItem;

  return (
    <ListComponent
      {...(isGrid ? { columns } : {})}
      onSearchTextChange={(text) => {
        setSearchText(text);
        setPages(1);
      }}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: items.length > pages * PAGE_SIZE,
        onLoadMore: () => setPages((p) => p + 1),
      }}
      searchBarPlaceholder="Search by name, category or part of a face..."
      searchBarAccessory={
        <ListComponent.Dropdown
          tooltip="Select Category"
          onChange={(value) => {
            setCategory(value);
            setPages(1);
          }}
        >
          <ListComponent.Dropdown.Item title="All Kaomoji" value="" />
          {categories.map((title) => (
            <ListComponent.Dropdown.Item key={title} title={title} value={title} />
          ))}
        </ListComponent.Dropdown>
      }
      throttle
    >
      <ListComponent.EmptyView icon={Icon.MagnifyingGlass} title="No Kaomoji Found" description="¯\_(ツ)_/¯" />
      {sections.map(([title, results]) => (
        <ListComponent.Section title={title} subtitle={sectionSizes.get(title) + ""} key={title}>
          {results.map((result) => (
            <ItemComponent
              key={`${title}:${result.id}`}
              searchResult={result}
              actions={
                <KaomojiActions
                  searchResult={result}
                  primaryAction={primaryAction}
                  isPinned={isFavorite(result)}
                  isRanked={rank(result) > 0}
                  toggleFavorite={toggleFavorite}
                  addKaomoji={addKaomoji}
                  resetRanking={resetRanking}
                  zoom={isGrid ? zoom : undefined}
                />
              }
            />
          ))}
        </ListComponent.Section>
      ))}
    </ListComponent>
  );
}
