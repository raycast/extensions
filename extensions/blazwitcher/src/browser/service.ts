import { readTabs, describeError } from "./chrome";
import { linkSpaceTabs, readSpaces } from "./ego-spaces";
import { discoverProfiles } from "./profiles";
import { browserDefinition, browserIds } from "./registry";
import { readBookmarks } from "./bookmarks";
import { readHistory } from "./history";
import { SearchIndex } from "../search/engine";
import type { StartupPreviewCache } from "./preview-cache";
import {
  browserEntryId,
  isScope,
  normalizeBrowserOptions,
  defaultBrowserOptions,
  type BrowserOptions,
  type DataSnapshot,
  type ResultRef,
  type SearchPage,
  type SearchRequest,
} from "./service-types";
import type {
  BrowserEntry,
  BrowserId,
  Profile,
  SearchResult,
  Source,
} from "../types";

const readers = {
  readTabs,
  readSpaces,
  discoverProfiles,
  readBookmarks,
  readHistory,
};
type Readers = Omit<typeof readers, "readSpaces"> & {
  readSpaces?: typeof readSpaces;
};
const files = ["bookmark", "history"] as const;
type FileSource = (typeof files)[number];
type TabSource = "tab" | "space";
const emptyStates = (): DataSnapshot["states"] => ({
  tab: { loading: false, warnings: [], count: 0 },
  bookmark: { loading: false, warnings: [], count: 0 },
  history: { loading: false, warnings: [], count: 0 },
});

interface Slot {
  entries: BrowserEntry[];
  loading: boolean;
  warnings: string[];
  previews?: Map<string, BrowserEntry[]>;
}
type Browser = Record<Source | "space", Slot> & {
  id: BrowserId;
  profiles: Profile[];
  discovery?: Promise<Profile[] | undefined>;
  tabProfileIds?: Set<string>;
};
const emptySlot = (): Slot => ({ entries: [], loading: false, warnings: [] });
function sourceState(slots: Slot[], count?: number) {
  return {
    loading: slots.some((slot) => slot.loading),
    cached: slots.some((slot) => slot.previews?.size),
    warnings: slots.flatMap((slot) => slot.warnings),
    count:
      count ??
      slots.reduce((total, slot) => {
        let rows = slot.entries.length;
        if (slot.previews)
          for (const entries of slot.previews.values()) rows += entries.length;
        return total + rows;
      }, 0),
  };
}

const browserState = (id: BrowserId): Browser => ({
  id,
  profiles: [],
  tab: emptySlot(),
  space: emptySlot(),
  bookmark: emptySlot(),
  history: emptySlot(),
});

function scopedEntry(
  entry: BrowserEntry,
  browserId: BrowserId,
  profile?: Profile,
): BrowserEntry {
  const id = browserEntryId(browserId, entry.id);
  if (
    entry.id === id &&
    entry.browserId === browserId &&
    (!profile || entry.profile === profile)
  )
    return entry;
  return {
    ...entry,
    browserId,
    id,
    ...(profile && { profile }),
  };
}

function scopedTabs(
  browser: Browser,
  tabs: BrowserEntry[],
  includeIncognito: boolean,
) {
  const { id, profiles, tabProfileIds } = browser;
  const sole =
    id === "chrome" && profiles.length === 1
      ? { ...profiles[0], browserId: id }
      : undefined;
  const entries: BrowserEntry[] = [];
  for (const tab of tabs) {
    if (tab.incognito && !includeIncognito) continue;
    if (tab.incognito) {
      entries.push(
        scopedEntry({ ...tab, profile: undefined, tabGroup: undefined }, id),
      );
      continue;
    }
    const profile = tab.profile ? { ...tab.profile, browserId: id } : sole;
    // 只有普通窗口的已确认归属才参与过滤。ego lite 的 Profile 选择只作用于文件。
    if (profile && tabProfileIds && !tabProfileIds.has(profile.id)) continue;
    entries.push(scopedEntry(tab, id, profile));
  }
  return entries;
}

// SQLite 已按时间倒序返回。只为进入全局上限的新记录补全归属，同一时间按组顺序保留。
function recent(
  groups: BrowserEntry[][],
  limit: number,
  incoming?: { rows: BrowserEntry[]; browserId: BrowserId; profile: Profile },
) {
  const byDate = (a: BrowserEntry, b: BrowserEntry) =>
    (b.visitedAt ?? 0) - (a.visitedAt ?? 0);
  const sources = groups.map((rows) => ({
    rows: rows.every((row, i) => i === 0 || byDate(rows[i - 1], row) <= 0)
      ? rows
      : rows.slice().sort(byDate),
    incoming: rows === incoming?.rows,
    offset: 0,
  }));
  const latest: BrowserEntry[] = [];
  while (latest.length < limit) {
    let next: (typeof sources)[number] | undefined;
    for (const group of sources) {
      if (group.offset === group.rows.length) continue;
      if (!next || byDate(group.rows[group.offset], next.rows[next.offset]) < 0)
        next = group;
    }
    if (!next) break;
    const row = next.rows[next.offset++];
    latest.push(
      next.incoming && incoming
        ? scopedEntry(row, incoming.browserId, incoming.profile)
        : row,
    );
  }
  return latest;
}

/** 单一索引保留来源身份；generation 隔离加载，version 和查询序号隔离动作。 */
export class BrowserService {
  private options = defaultBrowserOptions;
  private browsers: Browser[] = [];
  private profileId = "";
  private entries: Record<Source, BrowserEntry[]> = {
    tab: [],
    bookmark: [],
    history: [],
  };
  private states = emptyStates();
  private index = new SearchIndex([]);
  private version = 0;
  private generation = 0;
  private latestRequest = 0;
  private dataEpoch = 0;
  private searchToken = 0;
  private cache?: { key: string; results: SearchResult[]; requestId: number };
  private pending = new Set<Source>();
  private timer?: ReturnType<typeof setTimeout>;
  private tabGrace?: ReturnType<typeof setTimeout>;
  private historyQueue = Promise.resolve();

  constructor(
    private publish: (state: DataSnapshot) => void,
    private io: Readers = readers,
    private previews?: StartupPreviewCache,
  ) {}

  snapshot(): DataSnapshot {
    const tabWarnings: DataSnapshot["tabWarnings"] = {};
    const browserStates: DataSnapshot["browserStates"] = {};
    for (const browser of this.browsers) {
      const warnings = [...browser.tab.warnings, ...browser.space.warnings];
      if (warnings.length) tabWarnings[browser.id] = warnings;
      if (this.browsers.length > 1) {
        browserStates[browser.id] = {
          tab: sourceState([browser.tab, browser.space]),
          history: sourceState([browser.history]),
          bookmark: sourceState([browser.bookmark]),
        };
      }
    }
    return {
      version: this.version,
      dataEpoch: this.dataEpoch,
      profiles: this.browsers.flatMap(({ id: browserId, profiles }) =>
        profiles.map(({ id, name }) => ({ id, name, browserId })),
      ),
      profileId: this.profileId,
      tabWarnings,
      ...(this.browsers.length > 1 && { browserStates }),
      states: structuredClone(this.states),
    };
  }

  listSpaces(): BrowserEntry[] {
    return this.entries.tab.filter(
      (entry) =>
        entry.browserId === "egolite" &&
        entry.spaceId !== undefined &&
        !entry.tabId,
    );
  }

  private changed() {
    this.version++;
    this.searchToken++;
    this.cache = undefined;
    this.publish(this.snapshot());
  }

  // 首条结果立即发布。Ego lite 模式下合并随后密集到达的来源，结束时立即冲刷。
  private updated(source: Source) {
    this.pending.add(source);
    if (
      !this.options.browsers?.egolite ||
      !Object.values(this.entries).some((rows) => rows.length)
    ) {
      this.flush();
    } else {
      this.timer ??= setTimeout(() => this.flush(), 60);
    }
  }

  private flush(invalidate = false) {
    if (!this.pending.size && !invalidate) return;
    let indexChanged = invalidate;
    for (const source of this.pending) {
      const slots = this.browsers.flatMap((browser) => {
        if (source !== "tab" || browser.id !== "egolite")
          return [browser[source]];
        const { tab, space } = browser;
        if (tab.loading || space.loading) return [tab, space];
        const linked = linkSpaceTabs(tab.entries, space.entries);
        return [
          { ...tab, entries: linked.tabs },
          { ...space, entries: linked.spaces },
        ];
      });
      const groups = slots
        .flatMap((slot) => [slot.entries, ...(slot.previews?.values() ?? [])])
        .filter((rows) => rows.length);
      const entries =
        groups.length <= 1
          ? (groups[0] ?? [])
          : source === "history"
            ? recent(groups, this.options.historyLimit)
            : groups.flat();
      this.states[source] = sourceState(slots, entries.length);
      // 空间列表仅返回告警时，保留正在输入的查询及当前可操作的结果。
      const previous = this.entries[source];
      if (
        this.options.browsers?.egolite &&
        entries.length === previous.length &&
        entries.every((row, i) => previous[i] === row)
      )
        continue;
      this.entries[source] = entries;
      this.index.replaceSource(source, entries);
      indexChanged = true;
    }
    this.discardPending();
    if (indexChanged) this.changed();
    else this.publish(this.snapshot());
  }

  private discardPending() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pending.clear();
  }

  async configure(options: BrowserOptions, profileId?: string) {
    const normalized = normalizeBrowserOptions(options);
    const previous = this.options;
    const profileChanged =
      !normalized.browsers &&
      profileId !== undefined &&
      profileId !== this.profileId;
    const changed =
      JSON.stringify(previous) !== JSON.stringify(normalized) || profileChanged;
    const selectionChanged =
      JSON.stringify(previous.browsers) !== JSON.stringify(normalized.browsers);
    const dataChanged =
      !this.browsers.length ||
      Object.values(this.states).some((state) => state.loading) ||
      profileChanged ||
      selectionChanged ||
      previous.scope !== normalized.scope ||
      previous.historyLimit !== normalized.historyLimit ||
      previous.historyDays !== normalized.historyDays ||
      previous.includeIncognito !== normalized.includeIncognito ||
      previous.startupPreview !== normalized.startupPreview;
    this.options = normalized;
    if (selectionChanged) this.profileId = "";
    if (profileId !== undefined && !normalized.browsers)
      this.profileId = profileId;
    if (dataChanged) {
      if (!normalized.startupPreview) this.previews?.clear();
      return this.load(true);
    }
    if (changed) {
      this.dataEpoch++;
      this.index = new SearchIndex(
        [
          ...this.entries.tab,
          ...this.entries.history,
          ...this.entries.bookmark,
        ],
        this.options.searchStrategy,
        this.options,
      );
      this.changed();
    }
  }

  refresh() {
    return this.load();
  }

  /** 默认优先重试失败的来源。手动刷新会同时更新实时标签和 Space，保留文件索引。 */
  async recheckTabs(browserId?: BrowserId, refreshAll = false) {
    if (this.options.scope !== "all" && this.options.scope !== "tab") return;
    const generation = this.generation;
    const targets = this.browsers.filter(
      (browser) => !browserId || browser.id === browserId,
    );
    const failed = targets.some(
      (browser) => browser.tab.warnings.length || browser.space.warnings.length,
    );
    const reads = [];
    for (const browser of targets) {
      for (const source of ["tab", "space"] as const) {
        if (
          source === "space" &&
          (browser.id !== "egolite" || !this.io.readSpaces)
        )
          continue;
        if (!refreshAll && failed && !browser[source].warnings.length) continue;
        reads.push(this.loadTabSource(browser, source));
      }
    }
    if (!reads.length) return;
    this.states.tab.loading = true;
    this.publish(this.snapshot());
    await Promise.all(reads);
    if (generation === this.generation) this.flush();
  }

  clearPreviewCache() {
    this.dataEpoch++;
    const cleared = this.previews?.clear() ?? true;
    for (const browser of this.browsers) {
      for (const source of files) {
        const slot = browser[source];
        if (!slot.previews?.size) continue;
        slot.previews = undefined;
        this.pending.add(source);
      }
    }
    this.flush(true);
    return cleared;
  }

  pause() {
    this.generation++;
    this.searchToken++;
    this.cache = undefined;
    this.stopTabGrace();
    this.discardPending();
  }

  cancel(requestId: number) {
    if (!Number.isSafeInteger(requestId) || requestId < this.latestRequest)
      return;
    this.latestRequest = requestId;
    this.searchToken++;
    this.cache = undefined;
  }

  private warnings(id: BrowserId, messages: string[]) {
    if (!this.options.browsers) return messages;
    return messages.map(
      (message) => `${browserDefinition(id).name}: ${message}`,
    );
  }

  private stopTabGrace() {
    clearTimeout(this.tabGrace);
    this.tabGrace = undefined;
  }

  private async load(preview = false) {
    const generation = ++this.generation;
    const { scope, browsers, searchStrategy } = this.options;
    this.discardPending();
    this.stopTabGrace();
    this.historyQueue = Promise.resolve();
    this.dataEpoch++;
    this.browsers = browserIds
      .filter((id) => (browsers ? browsers[id] !== undefined : id === "chrome"))
      .map(browserState);
    this.entries = { tab: [], bookmark: [], history: [] };
    this.index = new SearchIndex([], searchStrategy, this.options);
    this.states = emptyStates();
    // 保留单 Chrome 首屏的标签优先级，限制等待自动化授权的时间。
    if (!browsers?.egolite && scope === "all") {
      this.tabGrace = setTimeout(() => {
        this.tabGrace = undefined;
        if (this.entries.bookmark.length || this.entries.history.length)
          this.changed();
      }, 200);
    }
    const wanted = files.filter(
      (source) => scope === "all" || scope === source,
    );
    const tabs = scope === "all" || scope === "tab";
    for (const browser of this.browsers) {
      for (const source of wanted) {
        browser[source].loading = true;
        this.states[source].loading = true;
      }
      if (tabs) {
        browser.tab.loading = true;
        this.states.tab.loading = true;
        if (browser.id === "egolite" && this.io.readSpaces)
          browser.space.loading = true;
      }
    }
    this.changed();
    await Promise.all(
      this.browsers.map(async (browser) => {
        const spaces = browser.space.loading
          ? this.loadTabSource(browser, "space")
          : undefined;
        const dataEpoch = this.dataEpoch;
        browser.discovery =
          wanted.length || this.options.browsers
            ? this.discover(browser, wanted)
            : undefined;
        const liveTabs = tabs ? this.loadTabSource(browser, "tab") : undefined;
        const selected = await browser.discovery;
        if (generation !== this.generation) return;
        browser.discovery = undefined;
        const fileReads = selected
          ? wanted.map((source) =>
              this.loadFileSource(
                browser,
                source,
                selected,
                preview,
                dataEpoch,
                wanted.length,
              ),
            )
          : [];
        await Promise.all([spaces, liveTabs, ...fileReads]);
      }),
    );
    if (generation === this.generation) this.flush();
  }

  private async discover(browser: Browser, wanted: FileSource[]) {
    const generation = this.generation;
    const { id } = browser;
    try {
      const { profiles, defaultId } = await this.io.discoverProfiles(
        browserDefinition(id).root,
      );
      if (generation !== this.generation) return;
      const choice = this.options.browsers?.[id];
      browser.profiles = choice
        ? profiles.map((profile) => ({ ...profile, browserId: id }))
        : profiles;
      const legacy =
        this.profileId === "all" ||
        profiles.some((p) => p.id === this.profileId)
          ? this.profileId
          : defaultId;
      const selection = choice === "recent" ? defaultId : (choice ?? legacy);
      if (id === "chrome" || !this.options.browsers?.chrome) {
        this.profileId = Array.isArray(selection)
          ? selection.length === 1
            ? selection[0]
            : "all"
          : selection;
      }
      const selected = profiles
        .filter(
          (p) =>
            selection === "all" ||
            (Array.isArray(selection)
              ? selection.includes(p.id)
              : selection === p.id),
        )
        .map((profile) => ({ ...profile, browserId: id }));
      browser.tabProfileIds =
        id === "chrome" && choice && choice !== "all" && profiles.length
          ? new Set(selected.map((profile) => profile.id))
          : undefined;
      return selected;
    } catch (error) {
      if (generation !== this.generation) return;
      browser.profiles = [];
      browser.tabProfileIds = undefined;
      for (const source of wanted) {
        browser[source] = {
          ...emptySlot(),
          warnings: this.warnings(id, [describeError(error, id)]),
        };
        this.updated(source);
      }
    }
  }

  private async loadTabSource(browser: Browser, source: TabSource) {
    const generation = this.generation;
    const { id, discovery } = browser;
    // 重试不推进全局 generation。以槽位身份阻止同一浏览器旧请求覆盖重试结果。
    const slot: Slot = { ...browser[source], loading: true, warnings: [] };
    browser[source] = slot;
    const live = () =>
      generation === this.generation && browser[source] === slot;
    try {
      if (source === "space") {
        const { entries, warnings } = await this.io.readSpaces!();
        if (!live()) return;
        slot.entries = entries.map((entry) => scopedEntry(entry, id));
        slot.warnings = this.warnings(id, warnings);
      } else {
        if (discovery) await discovery;
        if (!live()) return;
        const known = browser.profiles;
        const result = await this.io.readTabs(
          this.options.includeIncognito,
          discovery || known.length ? known : undefined,
          id,
        );
        if (!live()) return;
        slot.entries = scopedTabs(
          browser,
          result.tabs,
          this.options.includeIncognito,
        );
        slot.warnings = this.warnings(
          id,
          result.running
            ? (result.warnings ?? [])
            : [
                this.options.browsers
                  ? "The browser is not running. Start it and reopen the command to load tabs."
                  : "Chrome is not running. Start it and reopen the command to load tabs.",
              ],
        );
      }
    } catch (error) {
      if (!live()) return;
      slot.entries = [];
      slot.warnings = this.warnings(id, [describeError(error, id)]);
    }
    slot.loading = false;
    if (source === "tab") this.stopTabGrace();
    this.updated("tab");
  }

  // 大查询各持有 sqlite3 的 JSON、解析后的行与待合并记录。串行分配以降低峰值内存。
  private readProfileHistory(
    browserId: BrowserId,
    profile: Profile,
    generation: number,
    cacheEnabled: () => boolean,
    budget: number,
  ) {
    const { historyLimit, historyDays } = this.options;
    const read = async () => {
      if (generation !== this.generation) return;
      const rows = await this.io.readHistory(
        profile,
        historyLimit,
        historyDays,
      );
      if (generation !== this.generation) return;
      if (cacheEnabled())
        this.previews?.write("history", profile, rows, budget);
      this.mergeHistory(rows, browserId, profile);
    };
    if (historyLimit <= 5000) return read();
    const pending = this.historyQueue.then(read);
    this.historyQueue = pending.catch(() => {});
    return pending;
  }

  // 实时记录跨浏览器共用一个上限。缓存可能被撤销，不能让它挤掉已读的实时结果。
  private mergeHistory(
    rows: BrowserEntry[],
    browserId: BrowserId,
    profile: Profile,
  ) {
    if (!rows.length) return;
    const groups = this.browsers.flatMap((browser) =>
      browser.id === browserId
        ? [browser.history.entries, rows]
        : [browser.history.entries],
    );
    const latest = recent(groups, this.options.historyLimit, {
      rows,
      browserId,
      profile,
    });
    for (const browser of this.browsers) {
      browser.history.entries =
        this.browsers.length === 1
          ? latest
          : latest.filter((entry) => entry.browserId === browser.id);
    }
  }

  private async loadFileSource(
    browser: Browser,
    source: FileSource,
    selected: Profile[],
    preview: boolean,
    epoch: number,
    sourceCount: number,
  ) {
    const { id } = browser;
    const generation = this.generation;
    const options = this.options;
    const slot = browser[source];
    const cacheEnabled = () =>
      options.startupPreview && epoch === this.dataEpoch;
    if (preview && cacheEnabled() && this.previews) {
      const now = Date.now();
      const days = options.historyDays ?? 14;
      const since = days ? now - days * 86_400_000 : 0;
      const previews = new Map<string, BrowserEntry[]>();
      for (const profile of selected) {
        let rows = this.previews.read(
          source,
          profile,
          source === "history" ? options.historyLimit : 100,
        );
        if (!rows?.length) continue;
        if (source === "history")
          rows = rows.filter(
            ({ visitedAt = 0 }) => visitedAt >= since && visitedAt <= now,
          );
        if (rows.length) previews.set(profile.id, rows);
      }
      if (previews.size) {
        slot.previews = previews;
        this.updated(source);
      }
    }
    const warnings: string[] = [];
    const choice = options.browsers?.[id];
    if (!selected.length)
      warnings.push(
        options.browsers
          ? "No matching profile was found. Check Browsers and Profiles."
          : "No Chrome profile was found. Start Google Chrome and reopen the command.",
      );
    else if (Array.isArray(choice) && choice.length > selected.length)
      warnings.push(
        "Some selected profiles are unavailable. Check Browsers and Profiles.",
      );
    const bookmarks: BrowserEntry[] = [];
    const budget = Math.floor(
      (512 * 1024) /
        this.browsers.length /
        sourceCount /
        Math.max(1, selected.length),
    );
    for (const profile of selected) {
      if (generation !== this.generation) return;
      try {
        if (source === "history") {
          await this.readProfileHistory(
            id,
            profile,
            generation,
            cacheEnabled,
            budget,
          );
          if (generation !== this.generation) return;
        } else {
          const result = await this.io.readBookmarks(profile);
          if (generation !== this.generation) return;
          for (const row of result.entries)
            bookmarks.push(scopedEntry(row, id, profile));
          warnings.push(
            ...result.warnings.map((message) => `${profile.name}: ${message}`),
          );
          if (cacheEnabled()) {
            if (result.warnings.length) this.previews?.remove(source, profile);
            else this.previews?.write(source, profile, result.entries, budget);
          }
        }
      } catch (error) {
        if (generation !== this.generation) return;
        if (cacheEnabled()) this.previews?.remove(source, profile);
        warnings.push(`${profile.name}: ${describeError(error, id)}`);
      }
      // 每个 Profile 的实时读取（包括失败）立即淘汰该配置的缓存。
      const replaced = slot.previews?.delete(profile.id);
      if (
        profile !== selected.at(-1) &&
        (replaced ||
          (source === "history"
            ? slot.entries.length
            : !slot.entries.length && bookmarks.length))
      ) {
        if (source === "bookmark") slot.entries = bookmarks.slice();
        this.updated(source);
      }
    }
    browser[source] = {
      entries: source === "history" ? slot.entries : bookmarks,
      loading: false,
      warnings: this.warnings(id, warnings),
    };
    this.updated(source);
  }

  async search(request: SearchRequest): Promise<SearchPage> {
    if (
      !request ||
      !Number.isSafeInteger(request.requestId) ||
      request.requestId < this.latestRequest ||
      request.version !== this.version ||
      (request.scope !== "space" && !isScope(request.scope)) ||
      typeof request.query !== "string" ||
      (request.spaceId !== undefined &&
        (!Number.isSafeInteger(request.spaceId) || request.spaceId < 0)) ||
      !Number.isSafeInteger(request.offset) ||
      request.offset < 0
    )
      throw new Error("STALE_RESULT");
    this.latestRequest = request.requestId;
    const token = ++this.searchToken;
    const scope =
      this.options.scope === "all" ? request.scope : this.options.scope;
    // 仅单 Chrome 保留首次空搜索的标签优先行为。
    const searchScope =
      this.tabGrace !== undefined &&
      scope === "all" &&
      !request.query.trim() &&
      this.states.tab.loading &&
      this.entries.tab.length === 0
        ? "tab"
        : scope;
    const key = JSON.stringify([
      this.version,
      this.options.searchStrategy,
      request.browserId,
      request.spaceId,
      searchScope,
      request.query,
    ]);
    const results =
      this.cache?.key === key
        ? this.cache.results
        : await this.index.search(
            request.query,
            searchScope,
            () => token !== this.searchToken,
            request.browserId,
            request.spaceId,
          );
    if (token !== this.searchToken || request.version !== this.version)
      throw new Error("STALE_RESULT");
    this.cache = { key, results, requestId: request.requestId };
    return {
      requestId: request.requestId,
      version: this.version,
      total: results.length,
      offset: request.offset,
      results: results.slice(request.offset, request.offset + 50),
    };
  }

  entry(ref: ResultRef): BrowserEntry {
    if (
      !ref ||
      ref.version !== this.version ||
      ref.requestId !== this.latestRequest ||
      ref.requestId !== this.cache?.requestId
    )
      throw new Error("Results changed. Select a result again.");
    const entry = this.cache.results.find(
      (result) => result.entry.id === ref.id,
    )?.entry;
    if (!entry) throw new Error("Results changed. Select a result again.");
    return entry;
  }
}
