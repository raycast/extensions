import assert from "node:assert/strict";
import test from "node:test";
import { LokiiRequest, SearchPage, SearchResultItem } from "../src/lib/protocol";
import { InstalledLokiiApp, LokiiGateway, RaycastSearchSession } from "../src/lib/search-session";
import { LokiiClientError } from "../src/lib/socket-client";

function makeItem(name: string, overrides: Partial<SearchResultItem> = {}): SearchResultItem {
  return {
    name,
    path: `/Users/me/${name}`,
    isDir: false,
    size: 1024,
    modified: 1798860000,
    createdAt: 1798850000,
    extension: "txt",
    isOffline: false,
    ...overrides,
  };
}

class InMemoryLokiiAdapter implements LokiiGateway {
  reachable = true;
  installedApp: InstalledLokiiApp | undefined = { name: "Lokii", path: "/Applications/Lokii.app" };
  startResult = true;
  readonly queries: Array<{ request: LokiiRequest; signal?: AbortSignal }> = [];
  queryHandler: (request: LokiiRequest, signal?: AbortSignal) => Promise<SearchPage> = async () => ({
    items: [],
    hasMore: false,
    truncated: false,
  });

  async probe(): Promise<boolean> {
    return this.reachable;
  }

  async query(request: LokiiRequest, options: { socketPath?: string; signal?: AbortSignal }): Promise<SearchPage> {
    this.queries.push({ request, signal: options.signal });
    return this.queryHandler(request, options.signal);
  }

  async findInstalledApp(): Promise<InstalledLokiiApp | undefined> {
    return this.installedApp;
  }

  async startInBackground(): Promise<boolean> {
    if (this.startResult) {
      this.reachable = true;
    }
    return this.startResult;
  }

  async launchVisibly(): Promise<boolean> {
    if (this.startResult) {
      this.reachable = true;
    }
    return this.startResult;
  }
}

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 10));
}

test("RaycastSearchSession probes availability on empty query and distinguishes not-running vs not-installed", async () => {
  const gateway = new InMemoryLokiiAdapter();
  gateway.reachable = false;

  const session = new RaycastSearchSession(gateway, {
    initialSort: "relevance",
    includeOffline: true,
    debounceMs: 0,
  });

  session.start();
  await flushMicrotasks();
  assert.deepEqual(session.getSnapshot().view, {
    kind: "unavailable",
    reason: "not-running",
    appPath: "/Applications/Lokii.app",
  });

  gateway.installedApp = undefined;
  session.refresh();
  await flushMicrotasks();
  assert.deepEqual(session.getSnapshot().view, {
    kind: "unavailable",
    reason: "not-installed",
  });

  gateway.reachable = true;
  session.refresh();
  await flushMicrotasks();
  assert.deepEqual(session.getSnapshot().view, { kind: "home" });
  session.dispose();
});

test("RaycastSearchSession reports effectiveSort from backend and retains results without flickering while loading next query", async () => {
  const gateway = new InMemoryLokiiAdapter();
  let resolveSecondQuery!: (page: SearchPage) => void;
  let callIndex = 0;

  gateway.queryHandler = async () => {
    callIndex += 1;
    if (callIndex === 1) {
      return {
        items: [makeItem("big.iso", { size: 500_000_000 })],
        hasMore: false,
        truncated: false,
        effectiveSort: "size_desc",
      };
    }
    return new Promise<SearchPage>((resolve) => {
      resolveSecondQuery = resolve;
    });
  };

  const session = new RaycastSearchSession(gateway, {
    initialQuery: "size:>100m",
    initialSort: "relevance",
    includeOffline: true,
    debounceMs: 0,
  });

  session.start();
  await flushMicrotasks();

  const firstView = session.getSnapshot().view;
  assert.equal(firstView.kind, "results");
  if (firstView.kind === "results") {
    assert.equal(firstView.effectiveSort, "size_desc");
    assert.equal(firstView.items[0].name, "big.iso");
  }

  session.setQuery("report");
  const loadingSnapshot = session.getSnapshot();
  assert.equal(loadingSnapshot.isLoading, true);
  assert.equal(loadingSnapshot.view.kind, "results");
  if (loadingSnapshot.view.kind === "results") {
    assert.equal(loadingSnapshot.view.items[0].name, "big.iso");
  }

  resolveSecondQuery({
    items: [makeItem("report.pdf")],
    hasMore: false,
    truncated: false,
    effectiveSort: "relevance",
  });
  await flushMicrotasks();

  const secondSnapshot = session.getSnapshot();
  assert.equal(secondSnapshot.isLoading, false);
  assert.equal(secondSnapshot.view.kind, "results");
  if (secondSnapshot.view.kind === "results") {
    assert.equal(secondSnapshot.view.effectiveSort, "relevance");
    assert.equal(secondSnapshot.view.items[0].name, "report.pdf");
  }
  session.dispose();
});

test("RaycastSearchSession aborts in-flight loadMore when query changes and deduplicates paginated rows", async () => {
  const gateway = new InMemoryLokiiAdapter();
  let loadMoreSignal: AbortSignal | undefined;

  gateway.queryHandler = async (request, signal) => {
    if (request.q === "alpha" && !request.cursor) {
      return {
        items: [makeItem("a.txt"), makeItem("b.txt")],
        hasMore: true,
        nextCursor: "c1",
        truncated: false,
      };
    }
    if (request.q === "alpha" && request.cursor === "c1") {
      loadMoreSignal = signal;
      return new Promise<SearchPage>((resolve, reject) => {
        signal?.addEventListener("abort", () => {
          reject(new LokiiClientError("ABORTED", "aborted"));
        });
        setTimeout(() => {
          resolve({
            items: [makeItem("b.txt"), makeItem("c.txt")],
            hasMore: false,
            truncated: false,
          });
        }, 40);
      });
    }
    return {
      items: [makeItem("beta.txt")],
      hasMore: false,
      truncated: false,
    };
  };

  const session = new RaycastSearchSession(gateway, {
    initialQuery: "alpha",
    initialSort: "relevance",
    includeOffline: true,
    debounceMs: 0,
  });

  session.start();
  await flushMicrotasks();

  session.loadMore();
  await new Promise((resolve) => setTimeout(resolve, 60));

  let view = session.getSnapshot().view;
  assert.equal(view.kind, "results");
  if (view.kind === "results") {
    assert.deepEqual(
      view.items.map((item) => item.name),
      ["a.txt", "b.txt", "c.txt"],
    );
  }

  // Now verify an in-flight loadMore signal is aborted if query changes mid-flight.
  session.refresh();
  await flushMicrotasks();
  session.loadMore();
  assert.ok(loadMoreSignal);
  assert.equal(loadMoreSignal.aborted, false);

  session.setQuery("beta");
  assert.equal(loadMoreSignal.aborted, true);
  await flushMicrotasks();

  view = session.getSnapshot().view;
  assert.equal(view.kind, "results");
  if (view.kind === "results") {
    assert.deepEqual(
      view.items.map((item) => item.name),
      ["beta.txt"],
    );
  }
  session.dispose();
});

test("RaycastSearchSession handles excluded hint, errors, item trashing, and background recovery", async () => {
  const gateway = new InMemoryLokiiAdapter();
  const reportedErrors: Array<{ context: string }> = [];

  gateway.queryHandler = async (request) => {
    if (request.q === "/System") {
      return { items: [], hasMore: false, truncated: false, hint: "/System" };
    }
    if (request.q === "boom") {
      throw new LokiiClientError("TIMEOUT", "timed out");
    }
    if (request.q === "resume" && !gateway.reachable) {
      throw new LokiiClientError("NOT_RUNNING", "not running");
    }
    return {
      items: [makeItem("one.txt")],
      hasMore: false,
      truncated: false,
    };
  };

  const session = new RaycastSearchSession(gateway, {
    initialQuery: "/System",
    initialSort: "relevance",
    includeOffline: true,
    debounceMs: 0,
    onSearchError: (_err, context) => {
      reportedErrors.push({ context });
    },
  });

  session.start();
  await flushMicrotasks();
  assert.deepEqual(session.getSnapshot().view, {
    kind: "empty",
    effectiveQuery: "/System",
    reason: "excluded",
    hint: "/System",
  });

  session.setQuery("boom");
  await flushMicrotasks();
  assert.deepEqual(session.getSnapshot().view, {
    kind: "empty",
    effectiveQuery: "boom",
    reason: "error",
    errorMessage: "timed out",
  });
  assert.deepEqual(reportedErrors, [{ context: "search" }]);

  // Trashing the final item transitions directly to empty(no-matches).
  session.setQuery("one");
  await flushMicrotasks();
  assert.equal(session.getSnapshot().view.kind, "results");
  session.removeItemByPath("/Users/me/one.txt");
  assert.deepEqual(session.getSnapshot().view, {
    kind: "empty",
    effectiveQuery: "one",
    reason: "no-matches",
  });

  // Start in background after NOT_RUNNING re-executes the active query.
  gateway.reachable = false;
  session.setQuery("resume");
  await flushMicrotasks();
  assert.equal(session.getSnapshot().view.kind, "unavailable");

  const startOutcome = await session.startLokii("background");
  assert.deepEqual(startOutcome, { ok: true });
  await flushMicrotasks();

  const recoveredView = session.getSnapshot().view;
  assert.equal(recoveredView.kind, "results");
  if (recoveredView.kind === "results") {
    assert.equal(recoveredView.effectiveQuery, "resume");
  }
  session.dispose();
});
