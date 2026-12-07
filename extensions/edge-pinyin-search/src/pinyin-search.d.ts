export interface SearchableItem {
  type: "tab" | "bookmark";
  id: string;
  title: string;
  url: string;
  folderPath?: string;
  profileDir?: string;
  profileName?: string;
  windowId?: number;
  windowIndex?: number;
  tabId?: string;
  tabIndex?: number;
  currentWindow?: boolean;
  active?: boolean;
  lastAccessed?: number;
  dateAdded?: number;
}

export interface PreparedItem<T extends SearchableItem = SearchableItem> extends SearchableItem {
  _raw?: T;
}

export interface SearchResult<T extends SearchableItem = SearchableItem> {
  item: T;
  score: number;
  titleIndices: number[];
  urlIndices: number[];
  folderIndices: number[];
}

export function prepareItem<T extends SearchableItem>(item: T): T;
export function search<T extends SearchableItem>(
  preparedItems: T[],
  rawQuery: string,
  scope?: "all" | "tab" | "bookmark",
): SearchResult<T>[];
