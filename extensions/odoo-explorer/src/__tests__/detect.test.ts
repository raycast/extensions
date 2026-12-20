import { describe, expect, it } from "vitest";
import { MemoryCache } from "../lib/cache";
import { isAbortError } from "../lib/errors";
import { TRANSPORT_CACHE_KEY, createTransport } from "../lib/transport/detect";
import { FetchLike } from "../lib/transport/http";
import { createMockFetch, testProfile } from "./helpers";

type Params = { service: string; method: string; args: unknown[] };

function makeRouter(options: {
  json2: () => { status: number; body?: unknown; text?: string };
  legacy?: () => { status: number; body?: unknown; text?: string };
  authResult?: number | false;
}) {
  return createMockFetch((call) => {
    if (call.url.includes("/json/2/")) {
      return options.json2();
    }
    const params = (call.body?.params ?? {}) as Params;
    if (params.service === "common" && params.method === "authenticate") {
      return { status: 200, body: { result: options.authResult ?? 7 } };
    }
    return options.legacy?.() ?? { status: 200, body: { result: [] } };
  });
}

describe("createTransport", () => {
  it("uses explicit modes without probing", async () => {
    const mock = createMockFetch(() => ({ status: 200, body: [] }));
    const json2 = await createTransport({
      profile: testProfile,
      apiMode: "json2",
      fetchImpl: mock.fetchImpl,
    });
    const jsonrpc = await createTransport({
      profile: testProfile,
      apiMode: "jsonrpc",
      fetchImpl: mock.fetchImpl,
    });
    expect(json2.mode).toBe("json2");
    expect(jsonrpc.mode).toBe("jsonrpc");
    expect(mock.calls).toHaveLength(0);
  });

  it("auto-detects JSON-2 on success and caches it", async () => {
    const cache = new MemoryCache();
    const mock = makeRouter({ json2: () => ({ status: 200, body: [] }) });
    const transport = await createTransport({
      profile: testProfile,
      apiMode: "auto",
      fetchImpl: mock.fetchImpl,
      cache,
    });
    expect(transport.mode).toBe("json2");
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].url).toContain("/json/2/res.company/search_read");
    expect(cache.get(TRANSPORT_CACHE_KEY)).toBe("json2");
  });

  it("falls back to legacy JSON-RPC when the JSON-2 route is missing", async () => {
    const cache = new MemoryCache();
    const mock = makeRouter({
      json2: () => ({ status: 404, text: "Not Found" }),
      legacy: () => ({ status: 200, body: { result: [] } }),
    });
    const transport = await createTransport({
      profile: testProfile,
      apiMode: "auto",
      fetchImpl: mock.fetchImpl,
      cache,
    });
    expect(transport.mode).toBe("jsonrpc");
    expect(mock.calls.map((call) => call.url)).toEqual([
      "https://example.odoo.com/json/2/res.company/search_read",
      "https://example.odoo.com/jsonrpc",
      "https://example.odoo.com/jsonrpc",
    ]);
    expect(cache.get(TRANSPORT_CACHE_KEY)).toBe("jsonrpc");
  });

  it("falls back to legacy when JSON-2 is restricted by plan", async () => {
    const mock = makeRouter({
      json2: () => ({
        status: 403,
        body: { message: "External API is not available on your subscription plan" },
      }),
      legacy: () => ({ status: 200, body: { result: [] } }),
    });
    const transport = await createTransport({
      profile: testProfile,
      apiMode: "auto",
      fetchImpl: mock.fetchImpl,
    });
    expect(transport.mode).toBe("jsonrpc");
  });

  it("reports auth errors when both transports reject the credentials", async () => {
    const mock = makeRouter({
      json2: () => ({ status: 401, body: { message: "Unauthorized" } }),
      authResult: false,
    });
    await expect(
      createTransport({ profile: testProfile, apiMode: "auto", fetchImpl: mock.fetchImpl }),
    ).rejects.toMatchObject({ kind: "auth" });
  });

  it("does not fall back on network errors", async () => {
    const mock = createMockFetch(() => {
      throw new TypeError("fetch failed");
    });
    await expect(
      createTransport({ profile: testProfile, apiMode: "auto", fetchImpl: mock.fetchImpl }),
    ).rejects.toMatchObject({ kind: "network" });
    expect(mock.calls).toHaveLength(1);
  });

  it("uses the cached transport without network calls", async () => {
    const cache = new MemoryCache();
    cache.set(TRANSPORT_CACHE_KEY, "jsonrpc");
    const mock = createMockFetch(() => ({ status: 200, body: [] }));
    const transport = await createTransport({
      profile: testProfile,
      apiMode: "auto",
      fetchImpl: mock.fetchImpl,
      cache,
    });
    expect(transport.mode).toBe("jsonrpc");
    expect(mock.calls).toHaveLength(0);
  });

  it("propagates abort errors from the probe", async () => {
    const fetchImpl: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    const controller = new AbortController();
    const pending = createTransport({
      profile: testProfile,
      apiMode: "auto",
      fetchImpl,
      signal: controller.signal,
    });
    controller.abort();
    try {
      await pending;
      throw new Error("expected rejection");
    } catch (error) {
      expect(isAbortError(error)).toBe(true);
    }
  });
});
