import type { Image } from "@raycast/api";
import type { ReactNode } from "react";
import type { ExtensionPreferences } from "$lib/preferences";
import type { EntryKind, EntryTag } from "$lib/voyager/protocol";
import type { FileSelection } from "$lib/voyager/operations";

/** One list row. Locations, pinned folders, and folder entries share the same shape. */
export type EntryRowData = {
  id: string;
  name: string;
  kind: EntryKind;
  fileSelection?: FileSelection;
  /** Empty for pinned tabs whose path is unknown. */
  path?: string;
  icon?: Image.ImageLike;
  locationName?: string;
  size?: number;
  modifiedAt?: Date;
  isHidden?: boolean;
  tags?: EntryTag[];
};

export type EntrySection = {
  key: string;
  title?: string;
  children: ReactNode;
};

export type EntryViewMode = "list" | "grid";

export interface EntryListProps {
  isLoading: boolean;
  navigationTitle?: string;
  searchBarPlaceholder: string;
  /** When false, the query is narrowed manually via onSearchTextChange. */
  filtering?: boolean;
  onSearchTextChange?: (text: string) => void;
  pagination?: { pageSize: number; hasMore: boolean; onLoadMore: () => void };
  sections: EntrySection[];
  /** Empty view shown when sections are empty. Failure views also land here. */
  emptyView?: ReactNode;
  searchBarAccessory?: ReactNode;
  viewMode?: EntryViewMode;
  gridColumns?: number;
}

export interface EntryRowProps {
  entry: EntryRowData;
  actions: ReactNode;
  viewMode?: EntryViewMode;
  prefs?: ExtensionPreferences;
}

export interface EntryDropdownProps {
  view: EntryViewMode;
  onViewChange: (view: EntryViewMode) => void;
}

export type EntryRowActionPanelProps = {
  entry: EntryRowData;
  /** For folders, the list pushed in with ⏎. */
  target?: ReactNode;
  /** Push target for the detail view. */
  detailTarget?: ReactNode;
  /** Copy, move, and trash operations. The section only appears when a path exists. */
  mutation?: import("../shared/action-panel").MutationTarget;
  onOpenInVoyager: () => void;
};
