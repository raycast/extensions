import { List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRecentSearches } from "../hooks/useRecentSearches";
import { getApiKey, useSearch } from "../hooks/useSearch";
import { RecentSearchActions } from "../actions/RecentSearchActions";
import { VolumeItem } from "../types/google-books.dt";
import { bookCount, getCategory } from "../utils/books";
import { describeQuery } from "../utils/facets";
import { bookLogger, summarizeBook } from "../utils/log";
import { showSearchError } from "../utils/toast";
import { ApiKeySetup } from "./ApiKeySetup";
import { BookListItem } from "./BookListItem";
import { BookGrid } from "./BookGrid";
import type { ViewMode } from "../types/view-mode";
import { CategoryDropdown } from "./CategoryDropdown";
import { getEmptyViewProps } from "./searchEmptyView";

export function BookSearch({
  initialQuery = "",
  navigationTitle,
}: {
  initialQuery?: string;
  navigationTitle?: string;
}) {
  const [showDetail, setShowDetail] = useCachedState("show-detail", true);
  const [viewMode, setViewMode] = useCachedState<ViewMode>("view-mode", "list");
  const [searchText, setSearchText] = useState(initialQuery);
  const [activeFilter, setActiveFilter] = useState("");
  const isIdle = !searchText.trim();
  const recent = useRecentSearches(isIdle);
  const { items, loading, error, revalidate, pagination } = useSearch(searchText, recent.add);
  const emptyViewProps = getEmptyViewProps({ searchText, isLoading: loading, error, onRetry: revalidate });

  const toggleDetail = useCallback(() => {
    setShowDetail((prev) => !prev);
  }, [setShowDetail]);

  const handleSearchTextChange = useCallback(
    (text: string) => {
      setSearchText(text);
      // Raycast can report the same text again, and that isn't a new search.
      if (text !== searchText) setActiveFilter("");
    },
    [searchText],
  );

  const handleClearSearch = useCallback(() => {
    handleSearchTextChange("");
  }, [handleSearchTextChange]);

  const handleSelectionChange = (id: string | null) => {
    const item = items.find((book) => book.id === id);
    if (item) bookLogger.debug("Selected", summarizeBook(item));
  };

  const categorizedItems = useMemo(
    () =>
      items.reduce((acc: Record<string, VolumeItem[]>, item: VolumeItem) => {
        const category = getCategory(item) ?? "Other";
        if (!acc[category]) {
          acc[category] = [];
        }
        acc[category].push(item);
        return acc;
      }, {}),
    [items],
  );

  const filteredCategorizedItems = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(categorizedItems).filter(([category]) => !activeFilter || category === activeFilter),
      ),
    [categorizedItems, activeFilter],
  );

  const hasVisibleRows = Object.keys(filteredCategorizedItems).length > 0;
  // Raycast hides the empty view while `isLoading` is set, which would hide "Searching Google Books…".
  const showLoadingBar = (loading && hasVisibleRows) || (isIdle && recent.isLoading);
  const lastToastedError = useRef<Error>(undefined);
  useEffect(() => {
    if (loading || !error || !hasVisibleRows || lastToastedError.current === error) return;
    lastToastedError.current = error;
    showSearchError(error);
  }, [loading, error, hasVisibleRows]);

  const recentSearches = recent.recents.map(({ query }) => ({
    query,
    ...describeQuery(query),
    actions: (
      <RecentSearchActions
        query={query}
        onSearch={() => setSearchText(query)}
        onRemove={() => recent.remove(query)}
        onClear={recent.clear}
      />
    ),
  }));
  const renderSearch = (query: string) => <BookSearch initialQuery={query} navigationTitle="Find More Books" />;

  // Raycast asks for the key only when a command starts, and the field can be emptied while one is open.
  if (!getApiKey()) return <ApiKeySetup navigationTitle={navigationTitle} />;

  if (viewMode !== "list" && hasVisibleRows) {
    return (
      <BookGrid
        items={items}
        navigationTitle={navigationTitle}
        pagination={pagination}
        categorizedItems={categorizedItems}
        filteredCategorizedItems={filteredCategorizedItems}
        activeFilter={activeFilter}
        onFilterChange={setActiveFilter}
        isLoading={showLoadingBar}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onClearSearch={handleClearSearch}
        searchText={searchText}
        onSearchTextChange={handleSearchTextChange}
        onSelectionChange={handleSelectionChange}
        renderSearch={renderSearch}
      />
    );
  }

  return (
    <List
      throttle
      isShowingDetail={showDetail && hasVisibleRows}
      searchBarPlaceholder="Search Google Books by keywords..."
      navigationTitle={navigationTitle}
      isLoading={showLoadingBar}
      // Without the check, scrolling the recent searches would load more books.
      pagination={hasVisibleRows ? pagination : undefined}
      onSearchTextChange={handleSearchTextChange}
      onSelectionChange={handleSelectionChange}
      searchText={searchText}
      searchBarAccessory={
        items.length > 0 ? (
          <CategoryDropdown
            Dropdown={List.Dropdown}
            categorizedItems={categorizedItems}
            totalCount={items.length}
            value={activeFilter}
            onChange={setActiveFilter}
          />
        ) : null
      }
    >
      <List.EmptyView {...emptyViewProps} />
      <List.Section title="Recent Searches">
        {recentSearches.map(({ query, title, label, icon, actions }) => (
          <List.Item key={query} icon={icon} title={title} subtitle={label} actions={actions} />
        ))}
      </List.Section>
      {Object.keys(filteredCategorizedItems).map((category) => (
        <List.Section key={category} title={category} subtitle={bookCount(filteredCategorizedItems[category].length)}>
          {filteredCategorizedItems[category].map((item) => (
            <BookListItem
              key={item.id}
              item={item}
              showDetail={showDetail}
              toggleDetail={toggleDetail}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              onClearSearch={handleClearSearch}
              renderSearch={renderSearch}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
