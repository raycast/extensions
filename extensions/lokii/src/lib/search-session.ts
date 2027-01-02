import {
  FileTypeFilter,
  LokiiRequest,
  PAGE_SIZE,
  QuerySort,
  SearchPage,
  SearchResultItem,
  composeEffectiveQuery,
} from "./protocol";
import { LokiiClientError } from "./socket-client";

const DEFAULT_DEBOUNCE_MS = 35;

export interface InstalledLokiiApp {
  name: string;
  path: string;
}

export interface LokiiGateway {
  probe(options: {
    socketPath?: string;
    signal?: AbortSignal;
  }): Promise<boolean>;
  query(
    request: LokiiRequest,
    options: { socketPath?: string; signal?: AbortSignal },
  ): Promise<SearchPage>;
  findInstalledApp(): Promise<InstalledLokiiApp | undefined>;
  startInBackground(
    appPath: string,
    options?: { socketPath?: string; timeoutMs?: number },
  ): Promise<boolean>;
  launchVisibly(
    appPath: string,
    options?: { socketPath?: string; timeoutMs?: number },
  ): Promise<boolean>;
}

export type SearchViewState =
  | { readonly kind: "checking" }
  | {
      readonly kind: "unavailable";
      readonly reason: "not-running";
      readonly appPath: string;
    }
  | { readonly kind: "unavailable"; readonly reason: "not-installed" }
  | { readonly kind: "home" }
  | {
      readonly kind: "results";
      readonly rawQuery: string;
      readonly fileType: FileTypeFilter;
      readonly effectiveQuery: string;
      readonly items: readonly SearchResultItem[];
      readonly hasMore: boolean;
      readonly truncated: boolean;
      readonly effectiveSort: QuerySort;
    }
  | {
      readonly kind: "empty";
      readonly rawQuery: string;
      readonly fileType: FileTypeFilter;
      readonly effectiveQuery: string;
      readonly reason: "no-matches" | "excluded" | "error";
      readonly hint?: string;
      readonly errorMessage?: string;
    };

export interface SearchSessionSnapshot {
  readonly rawQuery: string;
  readonly fileType: FileTypeFilter;
  readonly effectiveQuery: string;
  readonly requestedSort: QuerySort;
  readonly includeOffline: boolean;
  readonly isLoading: boolean;
  readonly view: SearchViewState;
}

export type StartLokiiOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "not-installed" | "timeout" | "error";
      readonly message?: string;
    };

export interface SearchSessionOptions {
  initialQuery?: string;
  initialFileType?: FileTypeFilter;
  initialSort: QuerySort;
  includeOffline: boolean;
  socketPath?: string;
  debounceMs?: number;
  onSearchError?: (error: unknown, context: "search" | "load-more") => void;
}

function appendUniqueItems(
  existing: readonly SearchResultItem[],
  incoming: readonly SearchResultItem[],
): SearchResultItem[] {
  if (incoming.length === 0) {
    return [...existing];
  }
  const seen = new Set(existing.map((item) => item.path));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.path)) {
      seen.add(item.path);
      merged.push(item);
    }
  }
  return merged;
}

export class RaycastSearchSession {
  private readonly gateway: LokiiGateway;
  private readonly socketPath?: string;
  private readonly debounceMs: number;
  private readonly onSearchError?: (
    error: unknown,
    context: "search" | "load-more",
  ) => void;

  private rawQuery: string;
  private fileType: FileTypeFilter;
  private requestedSort: QuerySort;
  private includeOffline: boolean;
  private isLoading = true;
  private view: SearchViewState = { kind: "checking" };
  private knownAvailable = false;
  private nextCursor?: string;
  private isLoadingMore = false;
  private generation = 0;
  private queryAbort: AbortController | null = null;
  private loadMoreAbort: AbortController | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private readonly listeners = new Set<
    (snapshot: SearchSessionSnapshot) => void
  >();
  private snapshot: SearchSessionSnapshot;

  constructor(gateway: LokiiGateway, options: SearchSessionOptions) {
    this.gateway = gateway;
    this.socketPath = options.socketPath;
    this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.onSearchError = options.onSearchError;
    this.rawQuery = options.initialQuery ?? "";
    this.fileType = options.initialFileType ?? "all";
    this.requestedSort = options.initialSort;
    this.includeOffline = options.includeOffline;
    this.snapshot = this.buildSnapshot();
  }

  getSnapshot(): SearchSessionSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snapshot: SearchSessionSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  start(): void {
    if (this.disposed) {
      return;
    }
    this.scheduleExecution(0, { forceProbe: true });
  }

  setQuery(nextQuery: string): void {
    if (this.disposed || nextQuery === this.rawQuery) {
      return;
    }
    const prevEffective = this.effectiveQuery();
    this.rawQuery = nextQuery;
    const nextEffective = this.effectiveQuery();
    if (nextEffective === prevEffective) {
      this.emit();
      return;
    }
    this.scheduleExecution(nextEffective.length > 0 ? this.debounceMs : 0);
  }

  setFileType(nextFileType: FileTypeFilter): void {
    if (this.disposed || nextFileType === this.fileType) {
      return;
    }
    this.fileType = nextFileType;
    this.scheduleExecution(0);
  }

  applySearch(
    nextRawQuery: string,
    nextFileType: FileTypeFilter = "all",
  ): void {
    if (
      this.disposed ||
      (nextRawQuery === this.rawQuery && nextFileType === this.fileType)
    ) {
      return;
    }
    const prevEffective = this.effectiveQuery();
    this.rawQuery = nextRawQuery;
    this.fileType = nextFileType;
    const nextEffective = this.effectiveQuery();
    if (nextEffective === prevEffective) {
      this.emit();
      return;
    }
    this.scheduleExecution(0);
  }

  setSort(nextSort: QuerySort): void {
    if (this.disposed || nextSort === this.requestedSort) {
      return;
    }
    this.requestedSort = nextSort;
    if (this.effectiveQuery().length === 0) {
      this.emit();
      return;
    }
    this.scheduleExecution(0);
  }

  setIncludeOffline(nextIncludeOffline: boolean): void {
    if (this.disposed || nextIncludeOffline === this.includeOffline) {
      return;
    }
    this.includeOffline = nextIncludeOffline;
    if (this.effectiveQuery().length === 0) {
      this.emit();
      return;
    }
    this.scheduleExecution(0);
  }

  toggleIncludeOffline(): void {
    this.setIncludeOffline(!this.includeOffline);
  }

  refresh(): void {
    if (this.disposed) {
      return;
    }
    this.scheduleExecution(0, { forceProbe: true });
  }

  loadMore(): void {
    if (
      this.disposed ||
      this.isLoadingMore ||
      this.view.kind !== "results" ||
      !this.view.hasMore ||
      !this.nextCursor
    ) {
      return;
    }

    const gen = this.generation;
    const currentView = this.view;
    const cursor = this.nextCursor;
    const abort = new AbortController();

    this.loadMoreAbort?.abort();
    this.loadMoreAbort = abort;
    this.isLoadingMore = true;
    this.isLoading = true;
    this.emit();

    void (async () => {
      try {
        const page = await this.gateway.query(
          {
            q: currentView.effectiveQuery,
            limit: PAGE_SIZE,
            sort: this.requestedSort,
            include_offline: this.includeOffline,
            cursor,
          },
          { socketPath: this.socketPath, signal: abort.signal },
        );
        if (
          this.disposed ||
          abort.signal.aborted ||
          gen !== this.generation ||
          this.view.kind !== "results"
        ) {
          return;
        }
        this.nextCursor = page.nextCursor;
        this.view = {
          kind: "results",
          rawQuery: this.view.rawQuery,
          fileType: this.view.fileType,
          effectiveQuery: this.view.effectiveQuery,
          items: appendUniqueItems(this.view.items, page.items),
          hasMore: page.hasMore,
          truncated: page.truncated,
          effectiveSort: page.effectiveSort ?? this.view.effectiveSort,
        };
      } catch (error) {
        if (this.disposed || abort.signal.aborted || gen !== this.generation) {
          return;
        }
        if (error instanceof LokiiClientError) {
          if (error.code === "ABORTED") {
            return;
          }
          if (error.code === "NOT_RUNNING") {
            await this.transitionToUnavailable(gen, abort);
            return;
          }
        }
        this.onSearchError?.(error, "load-more");
      } finally {
        if (!this.disposed && gen === this.generation) {
          if (this.loadMoreAbort === abort) {
            this.loadMoreAbort = null;
          }
          this.isLoadingMore = false;
          this.isLoading = false;
          this.emit();
        }
      }
    })();
  }

  async startLokii(mode: "background" | "visible"): Promise<StartLokiiOutcome> {
    if (this.disposed) {
      return {
        ok: false,
        reason: "error",
        message: "Search session has been disposed.",
      };
    }

    let appPath: string | undefined =
      this.view.kind === "unavailable" && this.view.reason === "not-running"
        ? this.view.appPath
        : undefined;

    if (!appPath) {
      const app = await this.gateway.findInstalledApp();
      appPath = app?.path;
    }

    if (!appPath) {
      return { ok: false, reason: "not-installed" };
    }

    try {
      const ready =
        mode === "background"
          ? await this.gateway.startInBackground(appPath, {
              socketPath: this.socketPath,
            })
          : await this.gateway.launchVisibly(appPath, {
              socketPath: this.socketPath,
            });

      if (this.disposed) {
        return {
          ok: false,
          reason: "error",
          message: "Search session has been disposed.",
        };
      }

      if (!ready) {
        return { ok: false, reason: "timeout" };
      }

      this.knownAvailable = true;
      this.scheduleExecution(0);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        reason: "error",
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  removeItemByPath(targetPath: string): void {
    if (this.disposed || this.view.kind !== "results") {
      return;
    }
    const remaining = this.view.items.filter(
      (item) => item.path !== targetPath,
    );
    if (remaining.length === this.view.items.length) {
      return;
    }
    if (remaining.length === 0 && !this.view.hasMore) {
      this.nextCursor = undefined;
      this.view = {
        kind: "empty",
        rawQuery: this.view.rawQuery,
        fileType: this.view.fileType,
        effectiveQuery: this.view.effectiveQuery,
        reason: "no-matches",
      };
    } else {
      this.view = {
        ...this.view,
        items: remaining,
      };
    }
    this.emit();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.generation += 1;
    this.cancelInFlight();
    this.listeners.clear();
  }

  private effectiveQuery(): string {
    return composeEffectiveQuery(this.rawQuery, this.fileType);
  }

  private buildSnapshot(): SearchSessionSnapshot {
    return {
      rawQuery: this.rawQuery,
      fileType: this.fileType,
      effectiveQuery: this.effectiveQuery(),
      requestedSort: this.requestedSort,
      includeOffline: this.includeOffline,
      isLoading: this.isLoading,
      view: this.view,
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private cancelInFlight(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.queryAbort) {
      this.queryAbort.abort();
      this.queryAbort = null;
    }
    if (this.loadMoreAbort) {
      this.loadMoreAbort.abort();
      this.loadMoreAbort = null;
    }
    this.isLoadingMore = false;
  }

  private scheduleExecution(
    delayMs: number,
    options: { forceProbe?: boolean } = {},
  ): void {
    this.generation += 1;
    const gen = this.generation;
    this.cancelInFlight();
    this.nextCursor = undefined;

    const rawQuery = this.rawQuery;
    const fileType = this.fileType;
    const effectiveQuery = composeEffectiveQuery(rawQuery, fileType);

    if (effectiveQuery.length === 0) {
      if (this.knownAvailable && !options.forceProbe) {
        this.isLoading = false;
        this.view = { kind: "home" };
        this.emit();
        return;
      }

      this.isLoading = true;
      this.view = { kind: "checking" };
      this.emit();

      const abort = new AbortController();
      this.queryAbort = abort;
      void this.runProbe(gen, abort);
      return;
    }

    this.isLoading = true;
    if (this.view.kind !== "results") {
      this.view = { kind: "checking" };
    }
    this.emit();

    const queryState = { rawQuery, fileType, effectiveQuery };

    if (delayMs <= 0) {
      void this.runQuery(gen, queryState);
      return;
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.runQuery(gen, queryState);
    }, delayMs);
  }

  private async runProbe(gen: number, abort: AbortController): Promise<void> {
    const reachable = await this.gateway.probe({
      socketPath: this.socketPath,
      signal: abort.signal,
    });
    if (this.disposed || abort.signal.aborted || gen !== this.generation) {
      return;
    }
    if (reachable) {
      this.knownAvailable = true;
      this.isLoading = false;
      this.view = { kind: "home" };
      this.emit();
    } else {
      await this.transitionToUnavailable(gen, abort);
    }
  }

  private async runQuery(
    gen: number,
    queryState: {
      rawQuery: string;
      fileType: FileTypeFilter;
      effectiveQuery: string;
    },
  ): Promise<void> {
    if (this.disposed || gen !== this.generation) {
      return;
    }

    const abort = new AbortController();
    this.queryAbort = abort;
    const requestedSort = this.requestedSort;
    const includeOffline = this.includeOffline;
    const { rawQuery, fileType, effectiveQuery } = queryState;

    try {
      const page = await this.gateway.query(
        {
          q: effectiveQuery,
          limit: PAGE_SIZE,
          sort: requestedSort,
          include_offline: includeOffline,
        },
        { socketPath: this.socketPath, signal: abort.signal },
      );
      if (this.disposed || abort.signal.aborted || gen !== this.generation) {
        return;
      }

      this.knownAvailable = true;
      this.isLoading = false;

      if (page.items.length > 0) {
        this.nextCursor = page.nextCursor;
        this.view = {
          kind: "results",
          rawQuery,
          fileType,
          effectiveQuery,
          items: page.items,
          hasMore: page.hasMore,
          truncated: page.truncated,
          effectiveSort: page.effectiveSort ?? requestedSort,
        };
      } else if (page.hint) {
        this.nextCursor = undefined;
        this.view = {
          kind: "empty",
          rawQuery,
          fileType,
          effectiveQuery,
          reason: "excluded",
          hint: page.hint,
        };
      } else {
        this.nextCursor = undefined;
        this.view = {
          kind: "empty",
          rawQuery,
          fileType,
          effectiveQuery,
          reason: "no-matches",
        };
      }
      this.emit();
    } catch (error) {
      if (this.disposed || abort.signal.aborted || gen !== this.generation) {
        return;
      }
      if (error instanceof LokiiClientError) {
        if (error.code === "ABORTED") {
          return;
        }
        if (error.code === "NOT_RUNNING") {
          await this.transitionToUnavailable(gen, abort);
          return;
        }
      }

      const errorMessage =
        error instanceof Error ? error.message : "Failed to query Lokii.";
      this.nextCursor = undefined;
      this.isLoading = false;
      this.view = {
        kind: "empty",
        rawQuery,
        fileType,
        effectiveQuery,
        reason: "error",
        errorMessage,
      };
      this.emit();
      this.onSearchError?.(error, "search");
    } finally {
      if (this.queryAbort === abort) {
        this.queryAbort = null;
      }
    }
  }

  private async transitionToUnavailable(
    gen: number,
    abort?: AbortController,
  ): Promise<void> {
    this.knownAvailable = false;
    const installedApp = await this.gateway.findInstalledApp();
    if (this.disposed || abort?.signal.aborted || gen !== this.generation) {
      return;
    }
    this.nextCursor = undefined;
    this.isLoadingMore = false;
    this.isLoading = false;
    this.view = installedApp
      ? {
          kind: "unavailable",
          reason: "not-running",
          appPath: installedApp.path,
        }
      : { kind: "unavailable", reason: "not-installed" };
    this.emit();
  }
}
