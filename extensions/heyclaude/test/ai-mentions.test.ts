import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MENTION_CONTENT_MAX_CHARS,
  MENTION_SEARCH_LIMIT,
  entryMentionUri,
  parseEntryMentionUri,
  readEntryMention,
  searchEntryMentions,
} from "../src/ai-mentions";
import { detailCacheKey } from "../src/feed";
import type { RaycastTextCache } from "../src/runtime";

class MemoryCache implements RaycastTextCache {
  values = new Map<string, string>();
  get(key: string) {
    return this.values.get(key);
  }
  set(key: string, value: string) {
    this.values.set(key, value);
  }
  remove(key: string) {
    this.values.delete(key);
  }
}

function response(body: unknown, init: ResponseInit = {}) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

function searchPayload(query: string, results: unknown[]) {
  return {
    schemaVersion: 1,
    query,
    category: "all",
    count: results.length,
    total: results.length,
    limit: MENTION_SEARCH_LIMIT,
    offset: 0,
    nextOffset: null,
    results,
  };
}

const postgresResult = {
  category: "mcp",
  slug: "postgres-mcp-pro",
  title: "Postgres MCP Pro",
  description:
    "Inspect Postgres schemas, run guarded SQL, and get index recommendations.",
  tags: ["postgres"],
  canonicalUrl: "https://heyclau.de/entry/mcp/postgres-mcp-pro",
  repoUrl: "https://github.com/crystaldba/postgres-mcp",
  documentationUrl: "",
  downloadTrust: null,
  verificationStatus: "validated",
};

describe("AI Chat composer mentions", () => {
  it("round-trips entry URIs and refuses anything else", () => {
    const uri = entryMentionUri({ category: "mcp", slug: "postgres-mcp-pro" });
    assert.equal(uri, "heyclaude://entry/mcp/postgres-mcp-pro");
    assert.deepEqual(parseEntryMentionUri(uri), {
      category: "mcp",
      slug: "postgres-mcp-pro",
    });

    for (const bad of [
      "https://heyclau.de/entry/mcp/postgres-mcp-pro",
      "heyclaude://entry/mcp",
      "heyclaude://entry/mcp/postgres/extra",
      "heyclaude://entry/../secrets",
      "heyclaude://entry/mcp/..%2F..%2Fadmin",
      "heyclaude://entry/MCP/postgres",
      "heyclaude://entry/mcp/",
    ]) {
      assert.equal(parseEntryMentionUri(bad), null, bad);
    }
  });

  it("searches the registry and returns pointer items", async () => {
    const requested: string[] = [];
    const items = await searchEntryMentions({
      query: "postgres",
      iconForCategory: (category) =>
        category === "mcp" ? "network-16" : undefined,
      fetchFn: async (input) => {
        requested.push(String(input));
        return response(searchPayload("postgres", [postgresResult]));
      },
    });

    const url = new URL(requested[0]);
    assert.equal(
      url.origin + url.pathname,
      "https://heyclau.de/api/registry/search",
    );
    assert.equal(url.searchParams.get("q"), "postgres");
    assert.equal(url.searchParams.get("limit"), String(MENTION_SEARCH_LIMIT));
    assert.deepEqual(items, [
      {
        title: "Postgres MCP Pro",
        uri: "heyclaude://entry/mcp/postgres-mcp-pro",
        description:
          "MCP Servers · Inspect Postgres schemas, run guarded SQL, and get index recommendations.",
        icon: "network-16",
      },
    ]);
  });

  it("asks for the default ranking on an empty query and bounds descriptions", async () => {
    let requested = "";
    const items = await searchEntryMentions({
      query: "",
      fetchFn: async (input) => {
        requested = String(input);
        return response(
          searchPayload("", [
            { ...postgresResult, description: "word ".repeat(200) },
          ]),
        );
      },
    });
    assert.equal(new URL(requested).searchParams.get("q"), "");
    assert.equal(items.length, 1);
    assert.ok((items[0].description ?? "").length <= 160);
    assert.ok((items[0].description ?? "").endsWith("…"));
    assert.equal("icon" in items[0], false);
  });

  it("surfaces a failed registry search instead of an empty menu", async () => {
    await assert.rejects(
      searchEntryMentions({
        query: "postgres",
        fetchFn: async () => response({}, { status: 503 }),
      }),
      /Registry search responded with 503/,
    );
  });

  it("reads a mentioned entry as its detail summary plus full asset", async () => {
    const cache = new MemoryCache();
    const requested: string[] = [];
    const content = await readEntryMention({
      uri: "heyclaude://entry/mcp/postgres-mcp-pro",
      cache,
      fetchFn: async (input) => {
        requested.push(String(input));
        return response({
          detailMarkdown:
            "# Postgres MCP Pro\n\n## Safety notes\n- Unrestricted mode can write.",
          copyText: "Install:\nuvx postgres-mcp --access-mode=restricted",
        });
      },
    });

    assert.deepEqual(requested, [
      "https://heyclau.de/data/raycast/mcp/postgres-mcp-pro.json",
    ]);
    assert.equal(
      content,
      [
        "# Postgres MCP Pro\n\n## Safety notes\n- Unrestricted mode can write.",
        "Source: https://heyclau.de/entry/mcp/postgres-mcp-pro",
        "## Full asset\n\nInstall:\nuvx postgres-mcp --access-mode=restricted",
      ].join("\n\n"),
    );

    // A second read is served from the same detail cache the commands use.
    const again = await readEntryMention({
      uri: "heyclaude://entry/mcp/postgres-mcp-pro",
      cache,
      fetchFn: async () => {
        throw new Error("should read from cache");
      },
    });
    assert.equal(again, content);
    assert.ok(
      cache.get(detailCacheKey({ category: "mcp", slug: "postgres-mcp-pro" })),
    );
  });

  it("reads entries from a preview feed host when the override is set", async () => {
    const requested: string[] = [];
    const content = await readEntryMention({
      uri: "heyclaude://entry/skills/demo",
      cache: new MemoryCache(),
      feedUrl: "https://preview.example.com/data/raycast-index.json",
      fetchFn: async (input) => {
        requested.push(String(input));
        return response({ detailMarkdown: "# Demo", copyText: "body" });
      },
    });
    assert.deepEqual(requested, [
      "https://preview.example.com/data/raycast/skills/demo.json",
    ]);
    assert.match(
      content,
      /Source: https:\/\/preview\.example\.com\/entry\/skills\/demo/,
    );
  });

  it("bounds very large assets and points at the full entry", async () => {
    const content = await readEntryMention({
      uri: "heyclaude://entry/skills/huge",
      cache: new MemoryCache(),
      fetchFn: async () =>
        response({
          detailMarkdown: "# Huge",
          copyText: "x".repeat(MENTION_CONTENT_MAX_CHARS * 2),
        }),
    });
    assert.ok(content.length < MENTION_CONTENT_MAX_CHARS + 200);
    assert.match(
      content,
      /\[Truncated\. The full entry is at https:\/\/heyclau\.de\/entry\/skills\/huge\]$/,
    );
  });

  it("refuses foreign URIs before any network request", async () => {
    let fetched = false;
    await assert.rejects(
      readEntryMention({
        uri: "heyclaude://entry/../../etc/passwd",
        cache: new MemoryCache(),
        fetchFn: async () => {
          fetched = true;
          return response({});
        },
      }),
      /Not a HeyClaude entry/,
    );
    assert.equal(fetched, false);
  });

  it("propagates a missing detail payload as an error", async () => {
    await assert.rejects(
      readEntryMention({
        uri: "heyclaude://entry/mcp/missing",
        cache: new MemoryCache(),
        fetchFn: async () => response({}, { status: 404 }),
      }),
      /Detail responded with 404/,
    );
  });
});
