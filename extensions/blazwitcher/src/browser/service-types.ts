import type {
  BrowserId,
  BrowserSelection,
  Profile,
  Scope,
  SearchResult,
  SearchScope,
  Source,
} from "../types";
import { readBrowserSelection } from "./selection";
import { parseHistoryDays, parseHistoryLimit } from "./history";
import {
  defaultSearchParameters,
  normalizeSearchParameters,
  type SearchParameters,
} from "../search/config";
export interface SourceState {
  loading: boolean;
  warnings: string[];
  count: number;
  cached?: boolean;
}
export interface DataSnapshot {
  version: number;
  /** 同一次加载的渐进结果可保留上一页。切换配置、刷新或清缓存后失效。 */
  dataEpoch?: number;
  profiles: Pick<Profile, "id" | "name" | "browserId">[];
  tabWarnings?: Partial<Record<BrowserId, string[]>>;
  profileId: string;
  states: Record<Source, SourceState>;
  browserStates?: Partial<Record<BrowserId, Record<Source, SourceState>>>;
}
export interface SearchRequest {
  requestId: number;
  version: number;
  query: string;
  scope: SearchScope;
  browserId?: BrowserId;
  spaceId?: number;
  offset: number;
}
export interface SearchPage {
  requestId: number;
  version: number;
  total: number;
  offset: number;
  results: SearchResult[];
}
export interface ResultRef {
  id: string;
  version: number;
  requestId: number;
}
export interface BrowserOptions extends Partial<SearchParameters> {
  browsers?: BrowserSelection;
  scope: Scope;
  historyLimit: number;
  includeIncognito: boolean;
  startupPreview: boolean;
  searchStrategy?: "chrome" | "full-url";
  historyDays?: number;
}

export const defaultBrowserOptions: BrowserOptions = {
  ...defaultSearchParameters,
  scope: "all",
  historyLimit: 1000,
  includeIncognito: false,
  startupPreview: true,
  searchStrategy: "chrome",
  historyDays: 14,
};

export function isScope(value: unknown): value is Scope {
  return (
    typeof value === "string" &&
    ["all", "tab", "bookmark", "history"].includes(value)
  );
}

export function normalizeBrowserOptions(
  value: Partial<BrowserOptions>,
): BrowserOptions {
  if (!isScope(value.scope)) throw new Error("Invalid search source.");
  return {
    ...normalizeSearchParameters(value),
    browsers: readBrowserSelection(JSON.stringify(value.browsers)),
    scope: value.scope,
    historyLimit: parseHistoryLimit(
      value.historyLimit === undefined ? undefined : String(value.historyLimit),
    ),
    historyDays: parseHistoryDays(value.historyDays),
    searchStrategy: value.searchStrategy === "full-url" ? "full-url" : "chrome",
    includeIncognito: value.includeIncognito === true,
    startupPreview: value.startupPreview !== false,
  };
}

/** 保留 Chrome 的旧 ID；缓存与原生读取可能已携带浏览器前缀。 */
export function browserEntryId(browserId: BrowserId, id: string): string {
  return browserId === "chrome" || id.startsWith(`${browserId}:`)
    ? id
    : `${browserId}:${id}`;
}
