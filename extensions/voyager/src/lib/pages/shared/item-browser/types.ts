import type { ReactNode } from "react";
import type { EntryRowData, EntryViewMode } from "$lib/components/entry";

export type ItemBrowserSectionInput = {
  key: string;
  title?: string;
  entries: EntryRowData[];
};

export type ItemBrowserPresenterProps = {
  sections: ItemBrowserSectionInput[];
  isLoading: boolean;
  navigationTitle?: string;
  selectedItemId?: string;
  searchBarPlaceholder: string;
  filtering?: boolean;
  onSearchTextChange?: (text: string) => void;
  pagination?: { pageSize: number; hasMore: boolean; onLoadMore: () => void };
  emptyView?: ReactNode;
  /** Builds the list pushed in from a folder row. Without a path there is no push. */
  createDirectoryTarget: (entry: EntryRowData) => ReactNode | undefined;
  onOpenInVoyager: (entry: EntryRowData) => void;
  /** Builds the detail view. Without a path there is no detail. */
  createDetailTarget?: (entry: EntryRowData) => ReactNode | undefined;
  /** The displayed folder and the callback to refresh after a file operation. */
  mutation?: import("../../../components/shared/action-panel").MutationTarget;
  viewMode?: EntryViewMode;
  onViewModeChange?: (view: EntryViewMode) => void;
};
