import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

const cacheModule = `data:text/javascript,${encodeURIComponent(`
  export const entries = new Map();
  export class Cache {
    get(key) { return entries.get(key); }
    set(key, value) { entries.set(key, value); }
  }
  export const LocalStorage = {};
`)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@raycast/api") return nextResolve(cacheModule, context);
    return nextResolve(specifier === "./rss" ? "./rss.ts" : specifier, context);
  },
});
const { entries }: { entries: Map<string, string> } = await import(cacheModule);
const { loadFeedArticles } = await import("../src/utils/feed-data.ts");
hooks.deregister();

const feedUrl = "https://example.com/rss.xml";

function feedResponse(title: string, responseUrl = feedUrl): Response {
  const response = new Response(
    `<rss version="2.0"><channel><item><title>${title}</title><link>articles/one</link><pubDate>Fri, 11 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`,
  );
  Object.defineProperty(response, "url", { value: responseUrl });
  return response;
}

beforeEach(() => entries.clear());

test("reuses a fresh feed and replaces it on forced refresh", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => feedResponse("First"));
  const first = await loadFeedArticles(feedUrl);
  assert.deepEqual(await loadFeedArticles(feedUrl), first);
  assert.equal(fetch.mock.callCount(), 1);

  fetch.mock.mockImplementation(async () => feedResponse("Updated"));
  const updated = await loadFeedArticles(feedUrl, { refresh: true });
  assert.equal(updated.items[0].title, "Updated");
  assert.deepEqual(await loadFeedArticles(feedUrl), updated);
  assert.equal(fetch.mock.callCount(), 2);
});

test("keeps expired articles after a failed fetch when stale results are allowed", async (t) => {
  let now = 1_000;
  t.mock.method(Date, "now", () => now);
  const fetch = t.mock.method(globalThis, "fetch", async () => feedResponse("Saved"));
  const saved = await loadFeedArticles(feedUrl);

  now += 5 * 60_000;
  fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  assert.deepEqual(await loadFeedArticles(feedUrl, { allowStale: true }), { ...saved, isStale: true });
  await assert.rejects(loadFeedArticles(feedUrl), /HTTP 503/);
  await assert.rejects(loadFeedArticles("https://example.com/other.xml", { allowStale: true }), /HTTP 503/);
  assert.equal(fetch.mock.callCount(), 4);
  assert.deepEqual(
    [...entries.values()].map((entry) => JSON.parse(entry)),
    [saved],
  );
});

test("keeps credentials out of the cached redirect URL and preserves relative article links", async (t) => {
  const privateUrl = "https://reader:password@example.com/rss.xml?token=request-token";
  const responseUrl = "https://reader:password@cdn.example.com/feeds/news.xml?token=redirect-token#fragment";
  t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal(url.href, "https://example.com/rss.xml?token=request-token");
    assert.equal(
      new Headers(options.headers).get("Authorization"),
      `Basic ${Buffer.from("reader:password").toString("base64")}`,
    );
    return feedResponse("Private article", responseUrl);
  });

  const result = await loadFeedArticles(privateUrl);
  assert.equal(result.responseUrl, "https://cdn.example.com/feeds/news.xml");
  assert.equal(new URL(result.items[0].link!, result.responseUrl).href, "https://cdn.example.com/feeds/articles/one");
  assert.doesNotMatch([...entries.values()][0], /password|request-token|redirect-token|fragment/);
  assert.deepEqual(await loadFeedArticles(privateUrl), result);
});

test("removes credentials from a feed entry cached by an earlier build", async () => {
  const key = createHash("sha256").update(feedUrl).digest("hex");
  entries.set(key, JSON.stringify({ items: [], responseUrl: `${feedUrl}?token=old-token`, fetchedAt: Date.now() }));

  assert.equal((await loadFeedArticles(feedUrl)).responseUrl, feedUrl);
  assert.doesNotMatch(entries.get(key)!, /old-token/);
});
