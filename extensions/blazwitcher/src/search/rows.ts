import type { BrowserEntry, SearchScope, Source } from "../types";

/** Space 没有页面 URL。最近的标题只用于匹配，不进入可复制或高亮的 URL。 */
export function spaceKeywords(entry: BrowserEntry): string | undefined {
  if (
    entry.source !== "tab" ||
    entry.browserId !== "egolite" ||
    entry.spaceId === undefined ||
    entry.url
  )
    return undefined;
  return entry.spaceRecentTitles?.join(" ") ?? "";
}

/** 各来源独立替换。查标签或 Space 时不遍历所有历史，合并时按去重优先级输出。 */
export class SearchRows<
  Row extends {
    entry: BrowserEntry;
    original?: BrowserEntry;
    originalUrl?: string;
  },
> {
  private bySource: Record<Source, Row[]> = {
    tab: [],
    history: [],
    bookmark: [],
  };
  private spaces: Row[] = [];
  private legacy = new Set<Source>();
  private historyNewestFirst?: boolean;
  private bookmarkUrls?: Set<string>;

  private matchesSpace(entry: BrowserEntry, spaceId?: number) {
    if (spaceId === undefined) return true;
    const browserId = entry.browserId ?? entry.profile?.browserId ?? "chrome";
    if (browserId !== "egolite") return true;
    return entry.source === "tab" && entry.spaceId === spaceId;
  }

  get hasLegacyEntries() {
    return this.legacy.size > 0;
  }

  constructor(
    entries: BrowserEntry[],
    private build: (entry: BrowserEntry) => Row | undefined,
  ) {
    for (const entry of entries) {
      const row = build(entry);
      if (row) this.bySource[entry.source].push(row);
      if (!entry.browserId && !entry.profile) this.legacy.add(entry.source);
    }
    this.indexSpaces();
  }

  private indexSpaces() {
    this.spaces = this.bySource.tab.filter(
      ({ entry }) =>
        entry.browserId === "egolite" &&
        (entry.spaceId !== undefined || (!!entry.tabId && !entry.incognito)),
    );
  }

  select(scope: SearchScope, query: string, spaceId?: number) {
    const text = query.trim();
    const filter = (row: Row) => this.matchesSpace(row.entry, spaceId);
    if (scope === "space") {
      if (/^#\d+$/.test(text)) {
        const id = Number(text.slice(1));
        return {
          text: "",
          groups: [
            this.spaces.filter(
              ({ entry }) =>
                entry.spaceId === id && this.matchesSpace(entry, spaceId),
            ),
          ],
        };
      }
      return { text, groups: [this.spaces.filter(filter)] };
    }
    const { tab, history, bookmark } = this.bySource;
    return {
      text,
      groups:
        scope === "all"
          ? [
              tab.filter(filter),
              history.filter(filter),
              bookmark.filter(filter),
            ]
          : [this.bySource[scope].filter(filter)],
    };
  }

  /** 已达到最高分时，只有可能遮挡书签的历史还需要匹配。乱序历史必须继续参与排名。 */
  canSkipHistory(scope: SearchScope, url: string) {
    this.historyNewestFirst ??= this.bySource.history.every(
      (row, i, rows) =>
        i === 0 ||
        (rows[i - 1].entry.visitedAt ?? 0) >= (row.entry.visitedAt ?? 0),
    );
    if (!this.historyNewestFirst) return false;
    if (scope !== "all" || !this.bySource.bookmark.length) return true;
    if (this.hasLegacyEntries) return false; // 旧数据还按标题去重。
    this.bookmarkUrls ??= new Set(
      this.bySource.bookmark.map((row) => row.originalUrl ?? row.entry.url),
    );
    return !this.bookmarkUrls.has(url);
  }

  /** 只复用原引用，避免同 ID 的新页面沿用旧索引。 */
  replace(
    source: Source,
    entries: BrowserEntry[],
    release: (row: Row) => void,
  ) {
    this.legacy.delete(source);
    const previous = new Map<BrowserEntry, Row>();
    const next: Row[] = [];
    for (const row of this.bySource[source]) {
      const entry = row.original ?? row.entry;
      if (previous.has(entry)) release(row);
      else previous.set(entry, row);
    }
    for (const entry of entries) {
      if (!entry.browserId && !entry.profile) this.legacy.add(source);
      const row = previous.get(entry);
      if (row) {
        previous.delete(entry);
        next.push(row);
      } else {
        const added = this.build(entry);
        if (added) next.push(added);
      }
    }
    for (const row of previous.values()) release(row);
    this.bySource[source] = next;
    if (source === "tab") this.indexSpaces();
    if (source === "history") this.historyNewestFirst = undefined;
    if (source === "bookmark") this.bookmarkUrls = undefined;
  }
}
