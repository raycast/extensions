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
const page = (id) => ({
  object: "page",
  id,
  url: "https://notion.so/" + id,
  icon: null,
  properties: { title: { type: "title", title: richText(id) } },
});

function setup({ storage = {}, storedToken = "test-token", respond }) {
  const clientOptions = [];
  const api = {
    getPreferenceValues: () => ({}),
    OAuth: {
      RedirectMethod: { Web: "web" },
      PKCEClient: class {
        async getTokens() {
          return storedToken ? { accessToken: storedToken } : undefined;
        }
      },
    },
    LocalStorage: {
      getItem: async (key) => storage[key],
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
              const response = respond({ url: String(url) });
              return new Response(JSON.stringify(response.body ?? response), { status: response.status ?? 200 });
            },
          });
        }
      },
    },
  });
  return { widget: load("src/widgets/recent-pages.tsx"), clientOptions };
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

test("the widget reports signed out without a stored token and uses a 15 second request timeout", async () => {
  const signedOut = setup({ storedToken: null, respond: () => notFound });
  assert.deepEqual(await signedOut.widget.loadPages(), { status: "signed-out" });
  assert.equal(signedOut.clientOptions.length, 0);

  const connected = setup({ respond: () => notFound });
  assert.deepEqual(await connected.widget.loadPages(), { status: "ok", pages: [] });
  assert.equal(connected.clientOptions[0].timeoutMs, 15_000);
});
