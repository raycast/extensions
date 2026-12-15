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
  /** Destinations and reload callback for copy, move, and trash operations. */
  mutation?: import("../../../components/shared/action-panel").MutationTarget;
  viewMode?: EntryViewMode;
  onViewModeChange?: (view: EntryViewMode) => void;
};
