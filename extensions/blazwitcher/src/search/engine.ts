import {
  createSearcher,
  isStrictnessSatisfied,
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
import { RankedResults } from "./ranked-results";
import { SearchRows, spaceKeywords } from "./rows";
import { FullUrlSearchIndex } from "./full-url-engine";
import { normalizeRanges } from "./highlight";
import { letterMask } from "./letter-mask";
import { normalizeSearchParameters, type SearchParameters } from "./config";

export type SearchStrategy = "chrome" | "full-url";
interface IndexedEntry {
  entry: BrowserEntry;
  originalTitle: string;
  originalUrl: string;
  title: string;
  host: string;
  titleOffset: number;
  hostOffset: number;
  letterMask: number;
}
const MAX_CACHED_TEXT_LENGTH = 5000;

function indexEntry(
  entry: BrowserEntry,
  hosts: Map<string, string>,
): IndexedEntry | undefined {
  const originalTitle = entry.title;
  const originalUrl = entry.url;
  const keywords = spaceKeywords(entry);
  let host: string;
  let hostOffset = -1;
  if (keywords !== undefined) host = keywords;
  else {
    if (
      entry.source === "tab" &&
      (!originalTitle ||
        !originalUrl ||
        (entry.browserId !== "egolite" && originalUrl.startsWith("chrome://")))
    )
      return undefined;

    try {
      host = new URL(originalUrl).host;
      // 相同域名通常跨数千条历史重复。只在当前索引内复用，限制不同站点的额外开销。
      const cached = hosts.get(host);
      if (cached !== undefined) host = cached;
      else if (hosts.size < 1024) hosts.set(host, host);
    } catch {
      return undefined;
    }
    const authorityStart = originalUrl.indexOf("//") + 2;
    const authority = originalUrl.slice(authorityStart).split(/[/?#]/, 1)[0];
    hostOffset = authorityStart + authority.lastIndexOf("@") + 1;
    if (
      originalUrl.slice(hostOffset, hostOffset + host.length).toLowerCase() !==
      host.toLowerCase()
    )
      hostOffset = -1;
  }
  const title = originalTitle.trim();
  return {
    entry,
    originalTitle,
    originalUrl,
    title,
    host,
    titleOffset: originalTitle.length - originalTitle.trimStart().length,
    hostOffset,
    letterMask: letterMask(`${title}${host}`.toLocaleLowerCase()),
  };
}

/** 默认复用 Chrome 的标题与 host 语义，显式增强模式保留原完整网址策略。 */
export class SearchIndex {
  private rows: SearchRows<IndexedEntry>;
  private searchers = new Map<
    IndexedEntry,
    Searcher<IndexedEntry, "title" | "host">
  >();
  private cachedTextLength = 0;
  private enhanced?: FullUrlSearchIndex;
  private options: SearchParameters;

  constructor(
    entries: BrowserEntry[],
    strategy: SearchStrategy = "chrome",
    options?: Partial<SearchParameters>,
  ) {
    this.options = normalizeSearchParameters(options);
    const hosts = new Map<string, string>();
    this.rows = new SearchRows(
      strategy === "full-url" ? [] : entries,
      (entry) => indexEntry(entry, hosts),
    );
    if (strategy === "full-url") {
      this.enhanced = new FullUrlSearchIndex(entries, options);
    }
  }

  replaceSource(source: Source, entries: BrowserEntry[]) {
    if (this.enhanced) {
      this.enhanced.replaceSource(source, entries);
      return;
    }
    this.rows.replace(source, entries, (row) => {
      if (this.searchers.delete(row))
        this.cachedTextLength -= row.title.length + row.host.length;
    });
  }

  private match(
    row: IndexedEntry,
    query: string,
  ):
    | {
        hitRanges: Range[];
        fieldHitRanges: { title: Range[]; host: Range[] };
      }
    | undefined {
    let searcher = this.searchers.get(row);
    if (!searcher) {
      const length = row.title.length + row.host.length;
      if (this.cachedTextLength + length <= MAX_CACHED_TEXT_LENGTH) {
        searcher = createSearcher([row], {
          getFields: ({ title, host }) => ({ title, host }),
          mergeSpaces: true,
          isCharConsecutive: this.options.enableConsecutiveSearch,
        });
        this.searchers.set(row, searcher);
        this.cachedTextLength += length;
      } else {
        const lowerTitle = row.title.toLocaleLowerCase();
        const lowerHost = row.host.toLocaleLowerCase();
        if (
          lowerTitle.length === row.title.length &&
          lowerHost.length === row.host.length
        ) {
          const hitRanges = searchText(`${lowerTitle}${lowerHost}`, query, {
            strictCase: true,
            mergeSpaces: true,
            isCharConsecutive: this.options.enableConsecutiveSearch,
          });
          if (!hitRanges) return undefined;
          const titleEnd = row.title.length - 1;
          const hostStart = row.title.length;
          const hostEnd = hostStart + row.host.length - 1;
          const titleRanges: Range[] = [];
          const hostRanges: Range[] = [];
          for (const [start, end] of hitRanges) {
            const ts = Math.max(start, 0);
            const te = Math.min(end, titleEnd);
            if (ts <= te) titleRanges.push([ts, te]);
            const hs = Math.max(start, hostStart) - hostStart;
            const he = Math.min(end, hostEnd) - hostStart;
            if (hs <= he) hostRanges.push([hs, he]);
          }
          return {
            hitRanges,
            fieldHitRanges: { title: titleRanges, host: hostRanges },
          };
        }
        searcher = createSearcher([row], {
          getFields: ({ title, host }) => ({ title, host }),
          mergeSpaces: true,
          isCharConsecutive: this.options.enableConsecutiveSearch,
        });
      }
    }
    return searcher.search(query)[0];
  }

  async search(
    query: string,
    scope: SearchScope,
    cancelled: () => boolean = () => false,
    browserId?: BrowserId,
    spaceId?: number,
  ): Promise<SearchResult[]> {
    if (this.enhanced)
      return this.enhanced.search(query, scope, cancelled, browserId, spaceId);
    const { text: trimmedQuery, groups } = this.rows.select(
      scope,
      query,
      spaceId,
    );
    const normalized = trimmedQuery.toLocaleLowerCase();
    let requiredLetters = 0;
    for (const char of normalized) {
      const code = char.charCodeAt(0);
      if (code >= 97 && code <= 122) requiredLetters |= 1 << (code - 97);
    }
    const results = new RankedResults(this.options, "chrome", true);
    // 非空查询至少命中一段，空查询同分。在最高分满额后，后续稳定排序的同分行不可能入选。
    const bestScore = normalized ? -1 : 0;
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
        const source = row.entry.source;
        if (source !== "tab" && results.filledAtScore(source, bestScore)) {
          if (source === "bookmark") break;
          if (this.rows.canSkipHistory(scope, row.originalUrl)) continue;
        }
        if (!normalized) {
          results.push(
            {
              entry: row.entry,
              titleRanges: [],
              urlRanges: [],
              score: 0,
            },
            row.originalTitle,
            row.originalUrl,
          );
          continue;
        }
        const hit = this.match(row, normalized);
        // 与 Chrome createListSearcher 一样，合并空格后再检查严格度。
        if (!hit || !isStrictnessSatisfied(0.6, trimmedQuery, hit.hitRanges))
          continue;
        const result: SearchResult = {
          entry: row.entry,
          titleRanges: [],
          urlRanges: [],
          score: -hit.hitRanges.length,
        };
        // 大量同分匹配只需保留排名靠前的原文范围。
        if (!results.push(result, row.originalTitle, row.originalUrl)) continue;
        result.titleRanges = normalizeRanges(
          hit.fieldHitRanges.title,
          row.title.length,
        ).map(([start, end]): [number, number] => [
          start + row.titleOffset,
          end + row.titleOffset,
        ]);
        result.urlRanges =
          row.hostOffset < 0
            ? []
            : normalizeRanges(hit.fieldHitRanges.host, row.host.length).map(
                ([start, end]): [number, number] => [
                  start + row.hostOffset,
                  end + row.hostOffset,
                ],
              );
      }
    }
    return results.finish();
  }
}
