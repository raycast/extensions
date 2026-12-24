import { ReactNode } from "react";
import { ActionPanel, Grid } from "@raycast/api";
import { VolumeItem } from "../types/google-books.dt";
import { bookCount, getGridCover } from "../utils/books";
import type { ViewMode } from "../types/view-mode";
import { BookActionSections } from "../actions/BookActions";
import { CategoryDropdown } from "./CategoryDropdown";

interface BookGridProps {
  items: VolumeItem[];
  navigationTitle?: string;
  pagination: Grid.Props["pagination"];
  categorizedItems: Record<string, VolumeItem[]>;
  filteredCategorizedItems: Record<string, VolumeItem[]>;
  activeFilter: string;
  onFilterChange: (value: string) => void;
  isLoading: boolean;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onClearSearch: () => void;
  searchText: string;
  onSearchTextChange: (text: string) => void;
  onSelectionChange: (id: string | null) => void;
  renderSearch: (query: string) => ReactNode;
}

function BookGridItem({
  item,
  viewMode,
  onViewModeChange,
  onClearSearch,
  renderSearch,
}: {
  item: VolumeItem;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onClearSearch: () => void;
  renderSearch: (query: string) => ReactNode;
}) {
  return (
    <Grid.Item
      id={item.id}
      content={getGridCover(item)}
      title={item.volumeInfo?.title ?? "Untitled"}
      subtitle={item.volumeInfo?.authors?.[0] ?? "Various Authors"}
      actions={
        <ActionPanel>
          <BookActionSections
            item={item}
            viewMode={viewMode}
            onViewModeChange={onViewModeChange}
            onClearSearch={onClearSearch}
            renderSearch={renderSearch}
          />
        </ActionPanel>
      }
    />
  );
}

export function BookGrid({
  items,
  navigationTitle,
  pagination,
  categorizedItems,
  filteredCategorizedItems,
  activeFilter,
  onFilterChange,
  isLoading,
  viewMode,
  onViewModeChange,
  onClearSearch,
  searchText,
  onSearchTextChange,
  onSelectionChange,
  renderSearch,
}: BookGridProps) {
  const categorized = viewMode === "categorized-grid";
  const renderItem = (item: VolumeItem) => (
    <BookGridItem
      key={item.id}
      item={item}
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
      onClearSearch={onClearSearch}
      renderSearch={renderSearch}
    />
  );

  return (
    <Grid
      columns={5}
      aspectRatio="2/3"
      fit={Grid.Fit.Fill}
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      pagination={pagination}
      searchText={searchText}
      onSearchTextChange={onSearchTextChange}
      onSelectionChange={onSelectionChange}
      searchBarPlaceholder="Search Google Books by keywords..."
      searchBarAccessory={
        <CategoryDropdown
          Dropdown={Grid.Dropdown}
          categorizedItems={categorizedItems}
          totalCount={items.length}
          value={activeFilter}
          onChange={onFilterChange}
        />
      }
    >
      {categorized
        ? Object.keys(filteredCategorizedItems).map((category) => (
            <Grid.Section
              key={category}
              title={category}
              subtitle={bookCount(filteredCategorizedItems[category].length)}
            >
              {filteredCategorizedItems[category].map(renderItem)}
            </Grid.Section>
          ))
        : (activeFilter ? (categorizedItems[activeFilter] ?? []) : items).map(renderItem)}
    </Grid>
  );
}
