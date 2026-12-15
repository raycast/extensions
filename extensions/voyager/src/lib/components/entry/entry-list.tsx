import { Grid, List } from "@raycast/api";
import { createContext, useContext } from "react";
import type { EntryListProps, EntryViewMode } from "./types";

const viewModeValues: Record<EntryViewMode, EntryViewMode> = { list: "list", grid: "grid" };

export const useEntryViewMode = (viewMode?: EntryViewMode): EntryViewMode => viewModeValues[viewMode ?? "list"];

/** Grid is a separate component from List, so section children cannot share rendering code. Only the container is swapped per view. */
const useContainer = (viewMode: EntryViewMode) => (viewMode === "grid" ? Grid : List);
const useSection = (viewMode: EntryViewMode) => (viewMode === "grid" ? Grid.Section : List.Section);

interface ContainerContextValue {
  container: typeof List;
  section: typeof List.Section;
  dropdown: typeof List.Dropdown;
}

const ContainerContext = createContext<ContainerContextValue>({
  container: List,
  section: List.Section,
  dropdown: List.Dropdown,
});

/** Lets child items pick the components for the active view. */
export const useEntryListComponents = () => useContext(ContainerContext);

export const EntryListRoot = ({
  isLoading,
  navigationTitle,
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
    <ContainerContext.Provider
      value={{
        container: Container as typeof List,
        section: Section as typeof List.Section,
        dropdown: (resolved === "grid" ? Grid.Dropdown : List.Dropdown) as typeof List.Dropdown,
      }}
    >
      <Container
        {...(resolved === "grid" ? { columns: gridColumns } : {})}
        isLoading={isLoading}
        navigationTitle={navigationTitle}
        searchBarPlaceholder={searchBarPlaceholder}
        searchBarAccessory={searchBarAccessory as never}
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
    </ContainerContext.Provider>
  );
};
