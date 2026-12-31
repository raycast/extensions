import { Grid, List } from "@raycast/api";
import type { EntryListProps, EntryViewMode } from "./types";

const viewModeValues: Record<EntryViewMode, EntryViewMode> = { list: "list", grid: "grid" };

export const useEntryViewMode = (viewMode?: EntryViewMode): EntryViewMode => viewModeValues[viewMode ?? "list"];

/** Grid is a separate component from List, so section children cannot share rendering code. Only the container is swapped per view. */
const useContainer = (viewMode: EntryViewMode) => (viewMode === "grid" ? Grid : List);
const useSection = (viewMode: EntryViewMode) => (viewMode === "grid" ? Grid.Section : List.Section);

export const EntryListRoot = ({
  isLoading,
  navigationTitle,
  selectedItemId,
  searchBarPlaceholder,
  filtering,
  onSearchTextChange,
  pagination,
  sections,
  emptyView,
  searchBarAccessory,
  viewMode,
  gridColumns,
}: EntryListProps) => {
  const resolved = useEntryViewMode(viewMode);
  const Container = useContainer(resolved);
  const Section = useSection(resolved);
  const shownSections = sections.filter((section) => section.children !== null);
  return (
    <Container
      {...(resolved === "grid" ? { columns: gridColumns } : {})}
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      selectedItemId={selectedItemId}
      searchBarPlaceholder={searchBarPlaceholder}
      searchBarAccessory={searchBarAccessory}
      filtering={filtering}
      onSearchTextChange={onSearchTextChange}
      pagination={pagination}
    >
      {shownSections.length > 0
        ? shownSections.map((section) => (
            <Section key={section.key} title={section.title}>
              {section.children}
            </Section>
          ))
        : emptyView}
    </Container>
  );
};
