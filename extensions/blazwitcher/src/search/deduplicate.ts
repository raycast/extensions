import type { BrowserEntry, SearchResult, Source } from "../types";

export class SeenPages {
  private urls = new Map<string, Map<string, Source>>();
  private legacy = new Set<string>();

  /** 返回先前命中的来源。真实标签始终独立保留。 */
  record(
    entry: BrowserEntry,
    title = entry.title,
    url = entry.url,
  ): Source | undefined {
    const tab = entry.source === "tab";
    if (tab && (entry.incognito || !url)) return;
    // 仅兼容旧版无浏览器、无配置标识的 Chrome 输入。
    if (!entry.browserId && !entry.profile) {
      if (!tab && (this.legacy.has(title) || this.legacy.has(url)))
        return entry.source;
      if (title.trim()) this.legacy.add(title);
      if (url) this.legacy.add(url);
      return;
    }

    // 未知配置的标签无法证明与任何文件记录属于同一用户。
    if (!entry.profile) return;
    const browser = entry.browserId ?? entry.profile.browserId ?? "chrome";
    const key = `${browser}:${entry.profile.id}`;
    let seen = this.urls.get(key);
    if (!seen) {
      seen = new Map();
      this.urls.set(key, seen);
    }
    if (!tab && seen.has(url)) return seen.get(url);
    if (url) seen.set(url, entry.source);
  }
}

export function deduplicateResults(results: SearchResult[]): SearchResult[] {
  const seen = new SeenPages();
  const retained = new Set<SearchResult>();
  const sources: Source[] = ["tab", "history", "bookmark"];
  for (const source of sources) {
    for (const result of results) {
      if (result.entry.source === source && !seen.record(result.entry))
        retained.add(result);
    }
  }
  // 来源优先级只决定保留哪条记录，不改变其他结果的相关度排序。
  return results.filter((result) => retained.has(result));
}
