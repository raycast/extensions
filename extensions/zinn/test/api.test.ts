import { describe, expect, it } from "vitest";
import {
  ApiFailure,
  failureKind,
  liveUrl,
  logsMarkdown,
  looksLikeApiKey,
  previousRelease,
  statusTone,
  ZinnClient,
  type ContainerRelease,
} from "../src/api";

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: { status: number; body: unknown }[], calls: Call[]): typeof fetch {
  let i = 0;
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses[Math.min(i++, responses.length - 1)];
    return new Response(r.body === undefined ? "" : JSON.stringify(r.body), { status: r.status });
  }) as unknown as typeof fetch;
}

const rel = (number: number, status = "live"): ContainerRelease => ({
  number,
  image: `ghcr.io/x/y@sha256:${"a".repeat(64)}`,
  status,
  created_at: "2026-12-23T00:00:00Z",
});

describe("ZinnClient", () => {
  it("sends the key as a bearer token to the configured base, without a trailing slash", async () => {
    const calls: Call[] = [];
    const api = new ZinnClient({
      apiKey: " zdk_live_abcdefgh ",
      baseUrl: "https://api.example.test/",
      fetch: fakeFetch(
        [
          { status: 200, body: { id: "k1", org_id: "org-1" } },
          { status: 200, body: { results: [] } },
        ],
        calls,
      ),
    });
    await api.listApps();
    expect(calls[0].url).toBe("https://api.example.test/v1/api-keys/current");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer zdk_live_abcdefgh");
  });

  // A key reaches its org AND every sub-account; /v1/containers answers [] unless one org is named.
  it("names the key's own org on the app list, and asks for it only once", async () => {
    const calls: Call[] = [];
    const api = new ZinnClient({
      apiKey: "zdk_live_abcdefgh",
      fetch: fakeFetch(
        [
          { status: 200, body: { id: "k1", org_id: "org-1" } },
          { status: 200, body: { results: [{ id: "a1" }] } },
        ],
        calls,
      ),
    });
    expect((await api.listApps()).length).toBe(1);
    await api.listApps();
    expect(calls.map((c) => c.url.replace(/^https:\/\/[^/]+/, ""))).toEqual([
      "/v1/api-keys/current",
      "/v1/containers?org_id=org-1",
      "/v1/containers?org_id=org-1",
    ]);
  });

  it("follows the sites cursor to the last page", async () => {
    const calls: Call[] = [];
    const api = new ZinnClient({
      apiKey: "zdk_live_abcdefgh",
      fetch: fakeFetch(
        [
          {
            status: 200,
            body: {
              data: [{ id: "1", primary_domain: "a.test", status: "active" }],
              page: { has_more: true, next_cursor: "c2" },
            },
          },
          {
            status: 200,
            body: { data: [{ id: "2", primary_domain: "b.test", status: "active" }], page: { has_more: false } },
          },
        ],
        calls,
      ),
    });
    const sites = await api.listSites("shop");
    expect(sites.map((s) => s.id)).toEqual(["1", "2"]);
    expect(calls[1].url).toContain("cursor=c2");
    expect(calls[0].url).toContain("search=shop");
  });

  it("posts a rollback with the release number and an idempotency key", async () => {
    const calls: Call[] = [];
    const api = new ZinnClient({
      apiKey: "zdk_live_abcdefgh",
      fetch: fakeFetch([{ status: 202, body: rel(5) }], calls),
    });
    await api.rollback("app-1", 3, "idem-1");
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ release: 3 });
    expect((calls[0].init.headers as Record<string, string>)["Idempotency-Key"]).toBe("idem-1");
  });

  it("turns an error envelope into a typed failure carrying the API's own message", async () => {
    const api = new ZinnClient({
      apiKey: "zdk_live_abcdefgh",
      fetch: fakeFetch([{ status: 401, body: { detail: "Invalid API key" } }], []),
    });
    await expect(api.listApps()).rejects.toMatchObject({ kind: "auth", status: 401, message: "Invalid API key" });
  });

  it("reports a network failure as kind network, never as a server error", async () => {
    const api = new ZinnClient({
      apiKey: "zdk_live_abcdefgh",
      fetch: (async () => {
        throw new TypeError("fetch failed");
      }) as unknown as typeof fetch,
    });
    const err = await api.listApps().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiFailure);
    expect((err as ApiFailure).kind).toBe("network");
  });
});

describe("helpers", () => {
  it("rolls back to the newest earlier release that did not fail", () => {
    expect(previousRelease([rel(1), rel(2), rel(3, "failed"), rel(4)], 4)?.number).toBe(2);
    expect(previousRelease([rel(1)], 1)).toBeNull();
    expect(previousRelease([rel(1), rel(2)], null)).toBeNull();
  });

  it("prefers a custom domain for the live URL", () => {
    expect(liveUrl({ host: "x.zinndeploy.app", custom_domains: ["shop.test"] })).toBe("https://shop.test");
    expect(liveUrl({ host: "x.zinndeploy.app", custom_domains: [] })).toBe("https://x.zinndeploy.app");
  });

  it("maps statuses and keys", () => {
    expect(failureKind(402)).toBe("payment");
    expect(failureKind(503)).toBe("server");
    expect(statusTone("failed")).toBe("red");
    expect(statusTone("running")).toBe("green");
    expect(looksLikeApiKey("zdk_live_abcdefgh")).toBe(true);
    expect(looksLikeApiKey("zmcp_live_abcdefgh")).toBe(false);
  });

  it("renders every pod's logs and says so when there is none", () => {
    expect(logsMarkdown({ lines: 1, previous: false, pods: [] })).toContain("no logs");
    const md = logsMarkdown({
      lines: 1,
      previous: false,
      pods: [{ pod: "web-1", ready: false, restarts: 2, text: "boot\n" }],
    });
    expect(md).toContain("### web-1 (not ready) · 2 restarts");
    expect(md).toContain("boot");
  });
});
