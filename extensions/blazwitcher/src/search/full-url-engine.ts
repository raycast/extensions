import {
  createSearcher,
  search as searchText,
  type Searcher,
} from "text-search-engine";
import type {
  BrowserEntry,
  BrowserId,
  Range,
  SearchScope,
  SearchResult,
  Source,
} from "../types";
import { normalizeRanges } from "./highlight";
import { letterMask } from "./letter-mask";
import { SearchRows, spaceKeywords } from "./rows";
import { RankedResults } from "./ranked-results";
import { deduplicateResults } from "./deduplicate";
import { normalizeSearchParameters, type SearchParameters } from "./config";

interface IndexedEntry {
  entry: BrowserEntry;
  original?: BrowserEntry;
  title: string;
  url: string;
  titleMask: number;
  letterMask: number;
}

type FieldScope = "title" | "all";
type EntrySearcher = Searcher<IndexedEntry, "title" | "separator" | "url">;
const MAX_CACHED_TEXT_LENGTH = 5000;

function indexEntry(entry: BrowserEntry): IndexedEntry {
  const title = entry.title || entry.url;
  const url = spaceKeywords(entry) ?? entry.url;
  const titleMask = letterMask(title.toLocaleLowerCase());
  return {
    entry: entry.title ? entry : { ...entry, title },
    original: entry.title ? undefined : entry,
    title,
    url,
    titleMask,
    letterMask: titleMask | letterMask(url.toLocaleLowerCase()),
  };
}

export class FullUrlSearchIndex {
  private rows: SearchRows<IndexedEntry>;
  private searchers = new Map<
    IndexedEntry,
    Partial<Record<FieldScope, EntrySearcher>>
  >();
  private cachedTextLength = 0;
  private options: SearchParameters;
  constructor(
    entries: BrowserEntry[],
    private configured?: Partial<SearchParameters>,
  ) {
    this.options = normalizeSearchParameters(configured);
    this.rows = new SearchRows(entries, indexEntry);
  }

  replaceSource(source: Source, entries: BrowserEntry[]) {
    this.rows.replace(source, entries, (row) => {
      const cached = this.searchers.get(row);
      if (cached?.title) this.cachedTextLength -= row.title.length;
      if (cached?.all)
        this.cachedTextLength -= row.title.length + 1 + row.url.length;
      this.searchers.delete(row);
    });
  }

  private match(
    row: IndexedEntry,
    scope: FieldScope,
    query: string,
    fallbackQuery: string,
    lowerTitle: string,
  ):
    | {
        hitRanges: Range[];
        fieldHitRanges: { title: Range[]; url: Range[] };
      }
    | undefined {
    const cached = this.searchers.get(row);
    let searcher = cached?.[scope];
    if (!searcher) {
      const length =
        row.title.length + (scope === "all" ? 1 + row.url.length : 0);
      if (this.cachedTextLength + length <= MAX_CACHED_TEXT_LENGTH) {
        searcher = createSearcher([row], {
          getFields: ({ title, url }) => ({
            title,
            separator: scope === "all" ? "\n" : "",
            url: scope === "all" ? url : "",
          }),
          mergeSpaces: false,
          isCharConsecutive: this.options.enableConsecutiveSearch,
        });
        // SDK 在实例内保留拼音映射；限制缓存文本总长，避免长 URL 无界累积。
        this.searchers.set(row, { ...cached, [scope]: searcher });
        this.cachedTextLength += length;
      } else {
        // 缓存满额时，对无大小写长度展开的常见文本直接走无包装轻量匹配，避免 2 万条查询产生大量短命 Searcher 分配导致 GC 抖动。
        const lowerUrl =
          scope === "all" ? row.url.toLocaleLowerCase() : undefined;
        const canDirectMatch =
          lowerTitle.length === row.title.length &&
          (scope === "title" || lowerUrl!.length === row.url.length);
        if (canDirectMatch) {
          const text =
            scope === "title" ? lowerTitle : `${lowerTitle}\n${lowerUrl!}`;
          const searchOption = {
            strictCase: true,
            mergeSpaces: false,
            isCharConsecutive: this.options.enableConsecutiveSearch,
          };
          const hitRanges =
            searchText(text, query, searchOption) ??
            (fallbackQuery !== query
              ? searchText(text, fallbackQuery, searchOption)
              : undefined);
          if (!hitRanges) return undefined;
          if (scope === "title") {
            return {
              hitRanges,
              fieldHitRanges: { title: hitRanges, url: [] },
            };
          }
          const titleEnd = row.title.length - 1;
          const urlStart = row.title.length + 1;
          const urlEnd = urlStart + row.url.length - 1;
          const titleRanges: Range[] = [];
          const urlRanges: Range[] = [];
          for (const [start, end] of hitRanges) {
            const ts = Math.max(start, 0);
            const te = Math.min(end, titleEnd);
            if (ts <= te) titleRanges.push([ts, te]);
            const us = Math.max(start, urlStart) - urlStart;
            const ue = Math.min(end, urlEnd) - urlStart;
            if (us <= ue) urlRanges.push([us, ue]);
          }
          return {
            hitRanges,
            fieldHitRanges: { title: titleRanges, url: urlRanges },
          };
        }
        searcher = createSearcher([row], {
          getFields: ({ title, url }) => ({
            title,
            separator: scope === "all" ? "\n" : "",
            url: scope === "all" ? url : "",
          }),
          mergeSpaces: false,
          isCharConsecutive: this.options.enableConsecutiveSearch,
        });
      }
    }
    // 原顺序失败时只重试一次，防止短词先占用长词；仍由原引擎保证位置不重复。
    return (
      searcher.search(query)[0] ??
      (fallbackQuery !== query ? searcher.search(fallbackQuery)[0] : undefined)
    );
  }

  async search(
    query: string,
    scope: SearchScope,
    cancelled: () => boolean = () => false,
    browserId?: BrowserId,
    spaceId?: number,
  ): Promise<SearchResult[]> {
    const { text, groups } = this.rows.select(scope, query, spaceId);
    const normalized = text.toLocaleLowerCase();
    const fallbackQuery = normalized
      .split(/\s+/)
      .sort((a, b) => b.length - a.length)
      .join(" ");
    // 只用于排除必定不匹配的记录，实际匹配与命中范围仍由引擎计算。
    let requiredLetters = 0;
    for (const char of normalized) {
      const code = char.charCodeAt(0);
      if (code >= 97 && code <= 122) requiredLetters |= 1 << (code - 97);
    }
    // 旧 API 可不传展示上限，且无来源身份的历史数据需要先排序再按标题去重。
    const results =
      this.configured?.historyDisplayCount !== undefined &&
      this.configured.bookmarkDisplayCount !== undefined &&
      (scope !== "all" || !this.rows.hasLegacyEntries)
        ? new RankedResults(this.options, "full-url", scope === "all")
        : ([] as SearchResult[]);
    let processed = 0;
    for (const group of groups) {
      for (const row of group) {
        if (processed++ % 250 === 0) {
          await new Promise<void>((resolve) => setImmediate(resolve));
          if (cancelled()) return [];
        }
        if (
          browserId &&
          (row.entry.browserId ?? row.entry.profile?.browserId ?? "chrome") !==
            browserId
        )
          continue;
        if ((row.letterMask & requiredLetters) !== requiredLetters) continue;
        if (!normalized) {
          results.push({
            entry: row.entry,
            titleRanges: [],
            urlRanges: [],
            score: row.entry.active ? 1 : 0,
          });
          continue;
        }
        // 完整标题命中优先，网址的字面命中不能遮掉标题的拼音相关度。
        const lowerTitle = row.title.toLocaleLowerCase();
        const hit =
          ((row.titleMask & requiredLetters) === requiredLetters
            ? this.match(row, "title", normalized, fallbackQuery, lowerTitle)
            : undefined) ??
          this.match(row, "all", normalized, fallbackQuery, lowerTitle);
        if (!hit) continue;
        const ranges = normalizeRanges(
          hit.hitRanges,
          row.title.length + 1 + row.url.length,
        );
        const titleRanges = normalizeRanges(
          hit.fieldHitRanges.title,
          row.title.length,
        );
        const urlRanges = normalizeRanges(
          hit.fieldHitRanges.url,
          row.url.length,
        );
        const matched = ranges.reduce((sum, [a, b]) => sum + b - a + 1, 0);
        const span = ranges.at(-1)![1] - ranges[0][0] + 1;
        const titleOnly = titleRanges.length > 0 && urlRanges.length === 0;
        const score =
          (lowerTitle === normalized
            ? 1000
            : lowerTitle.startsWith(normalized)
              ? 500
              : 0) +
          (titleOnly ? 200 : titleRanges.length ? 100 : 0) +
          (50 * matched) / span -
          ranges.length;
        results.push({
          entry: row.entry,
          titleRanges,
          urlRanges:
            row.entry.spaceId !== undefined && !row.entry.url ? [] : urlRanges,
          score,
        });
      }
    }
    if (results instanceof RankedResults) return results.finish();
    const priority = { tab: 0, bookmark: 1, history: 2 };
    const ordered = results.sort(
      (a, b) =>
        b.score - a.score ||
        priority[a.entry.source] - priority[b.entry.source] ||
        (b.entry.visitedAt ?? 0) - (a.entry.visitedAt ?? 0),
    );
    if (
      this.configured?.historyDisplayCount === undefined &&
      this.configured?.bookmarkDisplayCount === undefined
    )
      return ordered;
    // 数量表示去重后的展示上限，重复标签不能占掉历史与书签名额。
    const candidates = scope === "all" ? deduplicateResults(ordered) : ordered;
    const counts = { history: 0, bookmark: 0 };
    return candidates.filter(({ entry }) => {
      const source = entry.source;
      if (source === "tab") return true;
      const key =
        source === "history" ? "historyDisplayCount" : "bookmarkDisplayCount";
      const limit =
        this.configured?.[key] === undefined ? Infinity : this.options[key];
      return ++counts[source] <= limit;
    });
  }
}
