import type { BrowserEntry, SearchResult } from "../types";
import type { SearchParameters } from "./config";
import { SeenPages } from "./deduplicate";

function byScore(a: SearchResult, b: SearchResult) {
  return b.score - a.score;
}

function compare(a: SearchResult, b: SearchResult) {
  return (
    b.score - a.score || (b.entry.visitedAt ?? 0) - (a.entry.visitedAt ?? 0)
  );
}

function samePage(a: BrowserEntry, b: BrowserEntry) {
  return (
    a.url === b.url &&
    a.profile?.id === b.profile?.id &&
    (a.browserId ?? a.profile?.browserId ?? "chrome") ===
      (b.browserId ?? b.profile?.browserId ?? "chrome")
  );
}

/**
 * 按 tab → history → bookmark 输入。先登记所有命中地址，再只留展示限额内的范围。
 * 即使历史没有挤进前十，也要挡住相同 Profile 的重复书签。
 */
export class RankedResults {
  private readonly tabs: SearchResult[] = [];
  private readonly history: SearchResult[] = [];
  private readonly bookmarks: SearchResult[] = [];
  private readonly seen?: SeenPages;

  constructor(
    private options: SearchParameters,
    private strategy: "chrome" | "full-url",
    deduplicate: boolean,
  ) {
    if (deduplicate) this.seen = new SeenPages();
  }

  filledAtScore(source: "history" | "bookmark", score: number) {
    return source === "history"
      ? this.history[this.options.historyDisplayCount - 1]?.score === score
      : this.bookmarks[this.options.bookmarkDisplayCount - 1]?.score === score;
  }

  push(result: SearchResult, title?: string, url?: string): boolean {
    const { entry } = result;
    const previous = this.seen?.record(entry, title, url);
    if (entry.source === "tab") {
      this.tabs.push(result);
      return true;
    }
    if (previous && (previous !== entry.source || this.strategy === "chrome"))
      return false;
    const history = entry.source === "history";
    const list = history ? this.history : this.bookmarks;
    const limit = history
      ? this.options.historyDisplayCount
      : this.options.bookmarkDisplayCount;
    const rank = history || this.strategy === "full-url" ? compare : byScore;
    if (list.length === limit && rank(result, list[limit - 1]) >= 0)
      return false;

    // 完整网址模式先按相关度排名，同来源重复 URL 保留得分最高的那一条。
    if (previous) {
      const index = list.findIndex((row) => samePage(entry, row.entry));
      if (index !== -1) {
        if (compare(result, list[index]) >= 0) return false;
        list.splice(index, 1);
      }
    }
    let at = list.length;
    while (at > 0 && rank(result, list[at - 1]) < 0) at--;
    list.splice(at, 0, result);
    if (list.length > limit) list.pop();
    return true;
  }

  finish() {
    if (this.strategy === "full-url") {
      return [
        ...this.tabs.sort(compare),
        ...this.bookmarks,
        ...this.history,
      ].sort(byScore);
    }
    // JXA 没有最近访问时间，不能伪造；缺失时保留采集顺序。
    this.tabs
      .sort((a, b) => {
        const first = a.entry.lastAccessed;
        const second = b.entry.lastAccessed;
        return first === undefined || second === undefined ? 0 : second - first;
      })
      .sort((a, b) => Number(!!b.entry.active) - Number(!!a.entry.active));
    return [...this.tabs, ...this.history, ...this.bookmarks].sort(byScore);
  }
}
