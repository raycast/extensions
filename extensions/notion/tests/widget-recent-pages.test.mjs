import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@notionhq/client";
import * as notionSDK from "@notionhq/client";
import { createLoader } from "./load-module.mjs";

const richText = (...parts) => parts.map((plain_text) => ({ type: "text", plain_text, text: { content: plain_text } }));
const notFound = {
  status: 404,
  body: { object: "error", status: 404, code: "object_not_found", message: "Not found" },
};
const serverError = {
  status: 500,
  body: { object: "error", status: 500, code: "internal_server_error", message: "Internal server error" },
};
const page = (id, extra = {}) => ({
  object: "page",
  id,
  url: "https://notion.so/" + id,
  icon: null,
  properties: { title: { type: "title", title: richText(id) } },
  ...extra,
});

function setup({ storage = {}, storedToken = "test-token", respond, onOpen } = {}) {
  const clientOptions = [];
  const store = { ...storage };
  const opened = [];
  const api = {
    getPreferenceValues: () => ({}),
    open: async (url, app) => {
      if (onOpen) return onOpen(url, app);
      opened.push({ url, app });
    },
    OAuth: {
      RedirectMethod: { Web: "web" },
      PKCEClient: class {
        async getTokens() {
          return storedToken ? { accessToken: storedToken } : undefined;
        }
      },
    },
    LocalStorage: {
      getItem: async (key) => store[key],
      setItem: async (key, value) => {
        store[key] = value;
      },
    },
    Widget: {},
    Icon: {},
  };
  const load = createLoader({
    "@raycast/api": api,
    "@raycast/utils": {
      usePromise: () => ({}),
      OAuthService: class {
        constructor(options) {
          Object.assign(this, options);
        }
      },
    },
    "@notionhq/client": {
      ...notionSDK,
      Client: class extends Client {
        constructor(options) {
          clientOptions.push(options);
          super({
            ...options,
            maxRetries: 0,
            logger: () => {},
            fetch: async (url) => {
              const response = await respond({ url: String(url) });
              return new Response(JSON.stringify(response.body ?? response), { status: response.status ?? 200 });
            },
          });
        }
      },
    },
  });
  return { widget: load("src/widgets/recent-pages.tsx"), clientOptions, store, opened };
}

const recentEntries = (count) =>
  JSON.stringify(
    Array.from({ length: count }, (_, index) => ({
      id: "recent-" + (index + 1),
      type: "page",
      last_visited_time: 1000 - index,
    })),
  );

test("missing pages are skipped and later recent pages refill the widget up to 12 items", async () => {
  const missing = new Set(["recent-1", "recent-3"]);
  const { widget } = setup({
    storage: { RECENT_PAGES: recentEntries(15) },
    respond: ({ url }) => {
      const id = url.split("/").pop();
      return missing.has(id) ? notFound : page(id);
    },
  });

  const result = await widget.loadPages();
  assert.equal(result.status, "ok");
  assert.deepEqual(
    result.pages.map((p) => p.id),
    [2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((n) => "recent-" + n),
  );
});

test("archived and trashed pages and databases are skipped", async () => {
  const { widget } = setup({
    storage: {
      PINNED_PAGES: JSON.stringify([
        { id: "archived-page", type: "page", pinned_time: 4 },
        { id: "trashed-page", type: "page", pinned_time: 3 },
        { id: "trashed-db", type: "database", pinned_time: 2 },
        { id: "live-page", type: "page", pinned_time: 1 },
      ]),
    },
    respond: ({ url }) => {
      if (url.endsWith("/pages/archived-page")) return page("archived-page", { archived: true });
      if (url.endsWith("/pages/trashed-page")) return page("trashed-page", { in_trash: true });
      if (url.endsWith("/data_sources/trashed-db")) {
        return {
          object: "data_source",
          id: "trashed-db",
          title: richText("Trashed DB"),
          in_trash: true,
          icon: null,
        };
      }
      if (url.endsWith("/pages/live-page")) return page("live-page");
      return notFound;
    },
  });

  const result = await widget.loadPages();
  assert.equal(result.status, "ok");
  assert.deepEqual(
    result.pages.map((p) => p.id),
    ["live-page"],
  );
});

test("a database stored under its legacy ID and its data source ID appears only once", async () => {
  const { widget } = setup({
    storage: {
      PINNED_PAGES: JSON.stringify([
        { id: "legacy-database", type: "database", pinned_time: 2 },
        { id: "data-source", type: "database", pinned_time: 1 },
      ]),
      RECENT_PAGES: JSON.stringify([{ id: "page-1", type: "page", last_visited_time: 5 }]),
    },
    respond: ({ url }) => {
      if (url.includes("/pages/")) {
        const id = url.split("/").pop();
        return id === "page-1" ? page(id) : notFound;
      }
      if (url.endsWith("/databases/legacy-database")) {
        return { object: "database", id: "legacy-database", data_sources: [{ id: "data-source" }] };
      }
      if (url.endsWith("/data_sources/data-source")) {
        return {
          object: "data_source",
          id: "data-source",
          title: richText("Tasks"),
          last_edited_time: "2026-09-25T00:00:00Z",
          icon: null,
        };
      }
      return notFound;
    },
  });

  const result = await widget.loadPages();
  assert.equal(result.status, "ok");
  assert.deepEqual(
    result.pages.map((p) => [p.id, p.pinned]),
    [
      ["data-source", true],
      ["page-1", false],
    ],
  );
});

test("failed requests return an error state instead of an empty ok state", async () => {
  const { widget } = setup({
    storage: {
      RECENT_PAGES: JSON.stringify([
        { id: "page-1", type: "page", last_visited_time: 2 },
        { id: "db-1", type: "database", last_visited_time: 1 },
      ]),
    },
    respond: () => serverError,
  });

  const result = await widget.loadPages();
  assert.equal(result.status, "error");
});

test("database lookup does not fall through to another endpoint after a non-404 error", async () => {
  const requestedUrls = [];
  const { widget } = setup({
    storage: {
      RECENT_PAGES: JSON.stringify([{ id: "db-1", type: "database", last_visited_time: 1 }]),
    },
    respond: ({ url }) => {
      requestedUrls.push(url);
      throw new Error("Request timed out");
    },
  });

  const result = await widget.loadPages();
  assert.equal(result.status, "error");
  assert.equal(requestedUrls.length, 1);
  assert.match(requestedUrls[0], /\/data_sources\/db-1$/);
});

test("a shared deadline bounds the whole load and still returns pages that loaded in time", async () => {
  const { widget } = setup({
    storage: {
      RECENT_PAGES: JSON.stringify([
        { id: "fast-page", type: "page", last_visited_time: 2 },
        { id: "slow-db", type: "database", last_visited_time: 1 },
      ]),
    },
    respond: async ({ url }) => {
      if (url.endsWith("/pages/fast-page")) return page("fast-page");
      await new Promise((resolve) => setTimeout(resolve, 200));
      return notFound;
    },
  });

  const start = Date.now();
  const result = await widget.loadPages(50);
  assert.ok(Date.now() - start < 180);
  assert.equal(result.status, "ok");
  assert.deepEqual(
    result.pages.map((p) => p.id),
    ["fast-page"],
  );
});

test("tied recent timestamps break ties in favor of the latest stored entries", async () => {
  const tiedEntries = Array.from({ length: 14 }, (_, index) => ({
    id: "p" + (index + 1),
    type: "page",
    last_visited_time: 1000,
  }));
  const { widget } = setup({
    storage: { RECENT_PAGES: JSON.stringify(tiedEntries) },
    respond: ({ url }) => page(url.split("/").pop()),
  });

  const result = await widget.loadPages();
  assert.equal(result.status, "ok");
  assert.deepEqual(
    result.pages.map((p) => p.id),
    [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map((n) => "p" + n),
  );
});

test("legacy RECENTLY_OPENED_PAGES keeps its newest-first order", async () => {
  const legacy = Array.from({ length: 15 }, (_, index) => ({
    ...page("legacy-" + (index + 1)),
    last_edited_time: "2026-01-" + String(28 - index).padStart(2, "0") + "T00:00:00Z",
  }));
  const { widget } = setup({
    storage: { RECENTLY_OPENED_PAGES: JSON.stringify(legacy) },
    respond: ({ url }) => page(url.split("/").pop()),
  });

  const result = await widget.loadPages();
  assert.equal(result.status, "ok");
  assert.deepEqual(
    result.pages.map((p) => p.id),
    Array.from({ length: 12 }, (_, index) => "legacy-" + (index + 1)),
  );
});

test("opening a page from the widget saves the visit to RECENT_PAGES", async () => {
  const { widget, store, opened } = setup({
    storage: {
      RECENT_PAGES: JSON.stringify([
        { id: "page-1", type: "page", last_visited_time: 100 },
        { id: "page-2", type: "page", last_visited_time: 200 },
      ]),
    },
    respond: () => notFound,
  });

  await widget.openInNotion({ id: "pinned-only", object: "page", title: "Pinned", properties: {}, url: "https://notion.so/pinned-only" });
  assert.equal(opened.length, 1);
  let saved = JSON.parse(store.RECENT_PAGES);
  assert.deepEqual(
    saved.map((e) => e.id),
    ["page-1", "page-2", "pinned-only"],
  );

  await widget.openInNotion({ id: "page-1", object: "page", title: "Page 1", properties: {}, url: "https://notion.so/page-1" });
  saved = JSON.parse(store.RECENT_PAGES);
  assert.deepEqual(
    saved.map((e) => e.id),
    ["page-2", "pinned-only", "page-1"],
  );
});

test("the widget reports signed out without a stored token and uses a 15 second request timeout", async () => {
  const signedOut = setup({ storedToken: null, respond: () => notFound });
  assert.deepEqual(await signedOut.widget.loadPages(), { status: "signed-out" });
  assert.equal(signedOut.clientOptions.length, 0);

  const connected = setup({ respond: () => notFound });
  assert.deepEqual(await connected.widget.loadPages(), { status: "ok", pages: [] });
  assert.equal(connected.clientOptions[0].timeoutMs, 15_000);
});

test("recording a visit converts legacy RECENTLY_OPENED_PAGES entries to the RECENT_PAGES format", async () => {
  const legacy = [
    { ...page("legacy-page"), object: "page" },
    { ...page("legacy-database"), object: "database" },
  ];
  const { widget, store } = setup({
    storage: { RECENTLY_OPENED_PAGES: JSON.stringify(legacy) },
    respond: () => notFound,
  });

  const before = Date.now();
  await widget.recordRecentPage({ id: "new-page", object: "page", title: "New", properties: {} });
  const saved = JSON.parse(store.RECENT_PAGES);

  // Legacy entries were stored newest-first, so they are reversed to oldest-first before the new visit.
  assert.deepEqual(
    saved.map((entry) => [entry.id, entry.type]),
    [
      ["legacy-database", "database"],
      ["legacy-page", "page"],
      ["new-page", "page"],
    ],
  );
  for (const entry of saved) {
    assert.deepEqual(Object.keys(entry).sort(), ["id", "last_visited_time", "type"]);
    assert.equal(typeof entry.last_visited_time, "number");
  }
  assert.ok(saved[0].last_visited_time >= before);
  assert.ok(saved[1].last_visited_time >= before);

  // Search Notion reads `type` from RECENT_PAGES, so a migrated page must still be fetched as a page.
  assert.equal(saved.find((entry) => entry.id === "legacy-page").type, "page");
});

test("recording a visit keeps existing RECENT_PAGES entries unchanged", async () => {
  const { widget, store } = setup({
    storage: {
      RECENT_PAGES: JSON.stringify([{ id: "page-1", type: "page", last_visited_time: 100 }]),
      RECENTLY_OPENED_PAGES: JSON.stringify([{ ...page("legacy-page"), object: "page" }]),
    },
    respond: () => notFound,
  });

  await widget.recordRecentPage({ id: "db-1", object: "database", title: "DB", properties: {} });
  const saved = JSON.parse(store.RECENT_PAGES);
  assert.deepEqual(
    saved.map((entry) => [entry.id, entry.type]),
    [
      ["page-1", "page"],
      ["db-1", "database"],
    ],
  );
  assert.equal(saved[0].last_visited_time, 100);
});

test("an expired deadline starts no request and leaves no unhandled rejection", async () => {
  const requestedUrls = [];
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    const { widget } = setup({
      storage: {
        RECENT_PAGES: JSON.stringify([
          { id: "page-1", type: "page", last_visited_time: 2 },
          { id: "db-1", type: "database", last_visited_time: 1 },
        ]),
      },
      respond: async ({ url }) => {
        requestedUrls.push(url);
        await new Promise((resolve) => setTimeout(resolve, 20));
        throw new Error("Request failed");
      },
    });

    const result = await widget.loadPages(0);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(result.status, "error");
    assert.deepEqual(requestedUrls, []);
    assert.deepEqual(unhandled, []);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});
