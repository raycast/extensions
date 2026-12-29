import { describe, expect, it, vi } from "vitest";
import { articleMarkdown, escapeMarkdown, findUrl, laterTime } from "../src/lib/format";
import { ApiClient, normalizeBaseUrl } from "../src/lib/http";
import { bodyTemplate, buildPath, listOperations, type OpenApi } from "../src/lib/openapi";
import { ReadApi } from "../src/lib/read";

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

function server(answers: (call: Call) => { status?: number; body?: unknown; headers?: Record<string, string> }) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    const call: Call = {
      url,
      method: init.method ?? "GET",
      headers: init.headers as Record<string, string>,
      body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
    };
    calls.push(call);
    const { status = 200, body, headers } = answers(call);
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...headers },
    });
  }) as unknown as typeof fetch;
  return { calls, client: new ApiClient({ baseUrl: "https://api.example.com/", token: " secret ", fetchImpl }) };
}

describe("http", () => {
  it("normalizes the base URL", () => {
    expect(normalizeBaseUrl(" https://x.example.com/ ")).toBe("https://x.example.com");
    expect(normalizeBaseUrl("https://x.example.com/read/api/v1/")).toBe("https://x.example.com/read");
    for (const bad of ["x.example.com", "ftp://x", "https://user:pw@x.example.com"]) {
      expect(() => normalizeBaseUrl(bad)).toThrow();
    }
  });

  it("sends the token and never follows a redirect", async () => {
    const { calls, client } = server(() => ({ status: 302, headers: { location: "https://evil.example" } }));
    await expect(client.json("/api/v1/today")).rejects.toMatchObject({ code: "redirect" });
    expect(calls).toHaveLength(1);
    expect(calls[0].headers.Authorization).toBe("Bearer secret");
  });

  it("keeps the server's error code", async () => {
    const { client } = server(() => ({ status: 403, body: { error: { code: "insufficient_scope", message: "no" } } }));
    await expect(client.json("/x")).rejects.toMatchObject({ status: 403, code: "insufficient_scope" });
  });

  it("asks again while the AI is working, and gives up in the end", async () => {
    let n = 0;
    const { client } = server(() => (++n < 3 ? { status: 202, body: { waiting: true } } : { body: { answer: "yes" } }));
    expect(await client.whenReady("/ask", { method: "POST" }, 1_000, 1)).toEqual({ answer: "yes" });
    const never = server(() => ({ status: 202, body: { waiting: true } }));
    await expect(never.client.whenReady("/ask", {}, 5, 2)).rejects.toMatchObject({ code: "waiting" });
  });
});

describe("read", () => {
  it("maps places to filters, and words search what is read too", async () => {
    const { calls, client } = server(() => ({ body: { items: [] } }));
    const read = new ReadApi(client);
    await read.articles("folder:Tech: News");
    await read.articles("folder:Tech", "sqlite");
    await read.articles("show:edition", "sqlite");
    const query = calls.map((c) => Object.fromEntries(new URL(c.url).searchParams));
    expect(query[0]).toEqual({ show: "unread", folder: "Tech: News", limit: "50" });
    expect(query[1]).toEqual({ show: "all", folder: "Tech", q: "sqlite", limit: "50" });
    expect(query[2]).toEqual({ show: "all", q: "sqlite", limit: "50" });
  });

  it("changes an article with routes that released servers have, and takes it back", async () => {
    const { calls, client } = server(() => ({ status: 204 }));
    const read = new ReadApi(client);
    const undo = await read.change({ id: 7, state: "started", later: "someday" }, { do: "read" });
    await undo?.();
    await read.change({ id: 7 }, { do: "label", label: "a/b" });
    expect(calls.map((c) => [c.method, c.url.replace("https://api.example.com/api/v1", ""), c.body])).toEqual([
      ["PATCH", "/items/7", { state: "read" }],
      ["PATCH", "/items/7", { later: "someday" }],
      ["PATCH", "/items/7", { state: "started" }],
      ["PUT", "/items/7/labels/a%2Fb", undefined],
    ]);
  });

  it("translates until every paragraph is done", async () => {
    let done = 0;
    const { calls, client } = server(() => {
      done += 5;
      return { body: { translation: { title: "t", content: "c", translated: done, total: 10 } } };
    });
    expect((await new ReadApi(client, "de").translate(1)).translated).toBe(10);
    expect(calls).toHaveLength(2);
    expect(calls[0].body).toEqual({ lang: "de" });
  });
});

describe("openapi", () => {
  const api: OpenApi = {
    info: { title: "x", version: "1" },
    security: [{ token: [] }, { session: [] }],
    components: { schemas: { Due: { type: "object", properties: { date: { type: "string" } } } } },
    paths: {
      "/api/v1/items/{id}": {
        parameters: [],
        patch: {
          summary: "Change",
          tags: ["Articles"],
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { due: { $ref: "#/components/schemas/Due" }, n: { type: ["integer", "null"] } },
                },
              },
            },
          },
        },
      },
      "/api/v1/tokens": { post: { security: [{ session: [] }] } },
      "/api/v1/files": { post: {} },
    },
  };

  it("lists operations with their access, parameters and bodies", () => {
    const [change, tokens, files] = listOperations(api);
    expect(change.tokenAllowed).toBe(true);
    expect(change.parameters.map((p) => p.name)).toEqual(["id"]);
    expect(JSON.parse(bodyTemplate(api, change))).toEqual({ due: { date: "" }, n: null });
    expect(tokens.tokenAllowed).toBe(false);
    expect(files.body?.contentType).toBe("application/octet-stream");
  });

  it("encodes path values and refuses missing or climbing ones", () => {
    const [change] = listOperations(api);
    expect(buildPath(change, { id: "a/b c" })).toBe("/api/v1/items/a%2Fb%20c");
    expect(() => buildPath(change, { id: " " })).toThrow();
    expect(() => buildPath(change, { id: ".." })).toThrow();
  });
});

describe("format", () => {
  it("drops pictures and scripts from an article, and escapes its title", () => {
    const text = articleMarkdown({
      title: "A [link](https://x) # title",
      content: '<p>Hello <b>you</b></p><img src="https://track.example/p.gif"><script>alert(1)</script>',
      summary: "",
    } as never);
    expect(text).toContain("Hello **you**");
    expect(text).not.toContain("track.example");
    expect(text).not.toContain("alert");
    expect(text).toContain("\\[link\\]");
    expect(escapeMarkdown("a*b")).toBe("a\\*b");
  });

  it("finds a web address", () => {
    expect(findUrl("see https://example.com/a?b=1 now")).toBe("https://example.com/a?b=1");
    expect(findUrl("example.com/feed")).toBe("https://example.com/feed");
    expect(findUrl("not a url")).toBeUndefined();
    expect(findUrl(undefined)).toBeUndefined();
  });

  it("puts off to a time in the future", () => {
    const saturday = new Date(2027, 0, 2, 7);
    expect(new Date(laterTime("weekend", saturday)).getDate()).toBe(9);
    expect(new Date(laterTime("weekend", new Date(2027, 0, 1))).getDate()).toBe(2);
    expect(new Date(laterTime("tomorrow", saturday)).getDate()).toBe(3);
    expect(laterTime("someday")).toBe("someday");
  });
});
