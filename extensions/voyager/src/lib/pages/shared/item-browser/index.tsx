import { useState } from "react";
import { EntryList } from "$lib/components/entry";
import type { EntrySection } from "$lib/components/entry";
import { getExtensionPreferences } from "$lib/preferences";
import type { ItemBrowserPresenterProps } from "./types";

/** Renders sections in the given order. Ordering is never changed (same order as Voyager). */
export function ItemBrowserPresenter({
  sections,
  isLoading,
  navigationTitle,
  searchBarPlaceholder,
  filtering,
  onSearchTextChange,
  pagination,
  emptyView,
  createDirectoryTarget,
  createDetailTarget,
  mutation,
  onOpenInVoyager,
  viewMode,
  onViewModeChange,
}: ItemBrowserPresenterProps) {
  const [prefs] = useState(getExtensionPreferences);
  const entrySections: EntrySection[] = sections
    .filter((section) => section.entries.length > 0)
    .map((section) => ({
      key: section.key,
      title: section.title,
      children: section.entries.map((entry) => (
        <EntryList.Row
          key={entry.id}
          entry={entry}
          viewMode={viewMode}
          prefs={prefs}
          actions={
            <EntryList.RowActionPanel
              entry={entry}
              target={createDirectoryTarget(entry)}
              detailTarget={createDetailTarget ? createDetailTarget(entry) : undefined}
              mutation={mutation}
              onOpenInVoyager={() => onOpenInVoyager(entry)}
            />
          }
        />
      )),
    }));

  return (
    <EntryList
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      searchBarPlaceholder={searchBarPlaceholder}
      filtering={filtering}
      onSearchTextChange={onSearchTextChange}
      pagination={pagination}
      sections={entrySections}
      emptyView={emptyView}
      viewMode={viewMode}
      gridColumns={prefs.gridColumns}
      searchBarAccessory={
        onViewModeChange ? <EntryList.Dropdown view={viewMode ?? "list"} onViewChange={onViewModeChange} /> : undefined
      }
    />
  );
}

export type { ItemBrowserPresenterProps, ItemBrowserSectionInput } from "./types";
