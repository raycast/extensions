export type SearchMode = "auto" | "substring" | "wildcard" | "regex" | "fuzzy";

export type CaseSensitivity = "auto" | "sensitive" | "insensitive";

export type QuerySort =
  | "relevance"
  | "path_asc"
  | "size_desc"
  | "size_asc"
  | "modified_desc"
  | "modified_asc"
  | "created_desc"
  | "created_asc";

export type FileTypeFilter =
  "all" | "folder" | "doc" | "code" | "image" | "media" | "archive";

export interface LokiiRequest {
  q: string;
  mode?: SearchMode;
  limit?: number;
  case_sensitivity?: CaseSensitivity;
  include_offline?: boolean;
  sort?: QuerySort;
  match_path?: boolean;
  scope?: string;
  cursor?: string;
}

export interface WireFileEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  modified: number;
  createdAt: number;
  extension: string;
}

export interface WireResponse {
  results?: WireFileEntry[];
  error?: string | null;
  is_case_sensitive?: boolean;
  offline_indices?: number[];
  hint?: string;
  display_names?: Record<string, string>;
  effective_mode?: SearchMode;
  effective_sort?: QuerySort;
  has_more?: boolean;
  truncated?: boolean;
  next_cursor?: string;
  total_count?: number;
}

export interface SearchResultItem {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  modified: number;
  createdAt: number;
  extension: string;
  isOffline: boolean;
  displayName?: string;
}

export interface SearchPage {
  items: SearchResultItem[];
  hasMore: boolean;
  nextCursor?: string;
  truncated: boolean;
  hint?: string;
  isCaseSensitive?: boolean;
  effectiveMode?: SearchMode;
  effectiveSort?: QuerySort;
}

export interface SelectOption<T extends string> {
  value: T;
  title: string;
}

export interface QuickFilterPreset {
  id: string;
  title: string;
  subtitle: string;
  rawQuery: string;
  fileType: FileTypeFilter;
}

export const PAGE_SIZE = 50;

export const FILE_TYPE_OPTIONS: readonly SelectOption<FileTypeFilter>[] = [
  { value: "all", title: "All Files" },
  { value: "folder", title: "Folders" },
  { value: "doc", title: "Documents" },
  { value: "code", title: "Code" },
  { value: "image", title: "Images" },
  { value: "media", title: "Media" },
  { value: "archive", title: "Archives" },
];

export const SORT_OPTIONS: readonly SelectOption<QuerySort>[] = [
  { value: "relevance", title: "Relevance" },
  { value: "modified_desc", title: "Modified (Newest)" },
  { value: "modified_asc", title: "Modified (Oldest)" },
  { value: "size_desc", title: "Size (Largest)" },
  { value: "size_asc", title: "Size (Smallest)" },
  { value: "created_desc", title: "Created (Newest)" },
  { value: "path_asc", title: "Path (A-Z)" },
];

export const QUICK_FILTER_PRESETS: readonly QuickFilterPreset[] = [
  {
    id: "recent-week",
    title: "Modified in Last 7 Days",
    subtitle: "Files and folders changed recently",
    rawQuery: "mtime:<7d",
    fileType: "all",
  },
  {
    id: "large-files",
    title: "Large Files (> 100 MB)",
    subtitle: "Find heavy files sorted largest first",
    rawQuery: "size:>100m",
    fileType: "all",
  },
  {
    id: "documents",
    title: "Documents",
    subtitle: "PDFs, notes, spreadsheets, and Office docs",
    rawQuery: "",
    fileType: "doc",
  },
  {
    id: "source-code",
    title: "Source Code",
    subtitle: "Scripts, projects, and source files",
    rawQuery: "",
    fileType: "code",
  },
  {
    id: "images",
    title: "Images",
    subtitle: "Photos, screenshots, and vector assets",
    rawQuery: "",
    fileType: "image",
  },
];

export function normalizeSearchResponse(wire: WireResponse): SearchPage {
  const entries = Array.isArray(wire.results) ? wire.results : [];
  const offlineSet = new Set<number>(
    Array.isArray(wire.offline_indices) ? wire.offline_indices : [],
  );
  const displayNames = wire.display_names ?? {};

  const items: SearchResultItem[] = entries.map((entry, index) => {
    const rawDisplay = displayNames[String(index)]?.trim();
    const displayName =
      rawDisplay && rawDisplay !== entry.name ? rawDisplay : undefined;
    return {
      name: entry.name,
      path: entry.path,
      isDir: Boolean(entry.isDir),
      size: typeof entry.size === "number" ? entry.size : 0,
      modified: typeof entry.modified === "number" ? entry.modified : 0,
      createdAt: typeof entry.createdAt === "number" ? entry.createdAt : 0,
      extension: typeof entry.extension === "string" ? entry.extension : "",
      isOffline: offlineSet.has(index),
      displayName,
    };
  });

  const hint =
    typeof wire.hint === "string" && wire.hint.trim().length > 0
      ? wire.hint.trim()
      : undefined;

  return {
    items,
    hasMore: Boolean(wire.has_more),
    nextCursor:
      typeof wire.next_cursor === "string" && wire.next_cursor.length > 0
        ? wire.next_cursor
        : undefined,
    truncated: Boolean(wire.truncated),
    hint,
    isCaseSensitive: wire.is_case_sensitive,
    effectiveMode: wire.effective_mode,
    effectiveSort: wire.effective_sort,
  };
}

/**
 * Splits a Lokii query on top-level `|` operators without breaking quoted phrases
 * (`"..."`) or inline regex literals (`/pattern/[i]`).
 */
export function splitTopLevelOrClauses(input: string): string[] {
  const clauses: string[] = [];
  let start = 0;
  let inQuotes = false;
  let inRegex = false;
  let escaped = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (escaped) {
      escaped = false;
      continue;
    }

    if ((inQuotes || inRegex) && ch === "\\") {
      escaped = true;
      continue;
    }

    if (inQuotes) {
      if (ch === '"') {
        inQuotes = false;
      }
      continue;
    }

    if (inRegex) {
      if (ch === "/") {
        inRegex = false;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === "/") {
      const prev = i > 0 ? input[i - 1] : "";
      if (i === 0 || /\s|\||!/.test(prev)) {
        inRegex = true;
      }
      continue;
    }

    if (ch === "|") {
      clauses.push(input.slice(start, i));
      start = i + 1;
    }
  }

  clauses.push(input.slice(start));
  return clauses;
}

export function composeEffectiveQuery(
  rawQuery: string,
  fileType: FileTypeFilter,
): string {
  const trimmed = rawQuery.trim();
  if (fileType === "all") {
    return trimmed;
  }

  const typeToken = `type:${fileType}`;
  if (trimmed.length === 0) {
    return typeToken;
  }

  const clauses = splitTopLevelOrClauses(trimmed)
    .map((clause) => clause.trim())
    .filter((clause) => clause.length > 0);

  if (clauses.length === 0) {
    return typeToken;
  }

  return clauses.map((clause) => `${typeToken} ${clause}`).join(" | ");
}
