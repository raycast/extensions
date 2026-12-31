import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { caute, type TokenSource } from "../src/lib/http";
import { plain, search, spacesToSaveIn } from "../src/lib/library";
import { isAddress, keyKeeper, save, thingOf, writeNote } from "../src/lib/save";

type Answer = Response | Error;
const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

function server(...answers: Answer[]) {
  const sent: { url: string; init: RequestInit; headers: Record<string, string> }[] = [];
  const waits: number[] = [];
  const tokens: TokenSource = { token: async () => "one", rejected: vi.fn(async () => "two") };
  const api = caute({
    tokens,
    api: "https://api.test",
    sleep: async (ms) => void waits.push(ms),
    fetch: (async (url: string, init: RequestInit) => {
      sent.push({ url, init, headers: init.headers as Record<string, string> });
      const next = answers.shift();
      if (!next) throw new Error("nothing left to answer with");
      if (next instanceof Error) throw next;
      return next;
    }) as typeof fetch,
  });
  return { api, sent, waits, tokens, body: (n: number) => JSON.parse(String(sent[n].init.body)) };
}

describe("saving", () => {
  it("sends a lost save again as the same save", async () => {
    const s = server(new TypeError("dropped"), answer({}, 503), answer({ id: "c1", duplicate: false }, 202));
    expect(await save(s.api, { url: "https://example.com" }, { tags: ["a/b"] }, "k1")).toMatchObject({ id: "c1" });
    expect(s.sent.map((r) => r.headers["Idempotency-Key"])).toEqual(["k1", "k1", "k1"]);
    expect(new Set(s.sent.map((r) => r.init.body)).size).toBe(1);
    expect(s.body(0)).toEqual({
      source: "api",
      context: { source_app: "raycast" },
      tags: ["a/b"],
      url: "https://example.com",
    });
  });

  it("waits as long as it is told, and gives up in words", async () => {
    const s = server(
      answer({}, 429, { "retry-after": "7" }),
      answer({ title: "Storage is full.", detail: "Nothing was lost." }, 402),
    );
    await expect(save(s.api, { text: "x" }, {}, "k")).rejects.toThrow("Storage is full. Nothing was lost.");
    expect(s.waits).toEqual([7000]);
  });

  it("tries once more with a new token, and no more than once", async () => {
    const s = server(answer({}, 401), answer({ id: "c1" }, 202));
    await save(s.api, { text: "x" }, {}, "k");
    expect(s.sent[1].headers.Authorization).toBe("Bearer two");
    const again = server(answer({}, 401), answer({}, 401));
    await expect(save(again.api, { text: "x" }, {}, "k")).rejects.toThrow("signed Raycast out");
  });

  it("says where selected words came from, and nothing about the page otherwise", async () => {
    const s = server(answer({ id: "a" }), answer({ id: "b" }));
    const page = { url: "https://example.com/kelp", title: "Kelp" };
    await save(s.api, { text: "A line" }, { page }, "k");
    await save(s.api, { url: "https://example.com" }, { page }, "k");
    expect(s.body(0).context).toEqual({ source_app: "raycast", url: page.url, title: "Kelp", kind: "selection" });
    expect(s.body(1).context).toEqual({ source_app: "raycast" });
  });

  it("sends a file with its details beside it, and says which one couldn't be read", async () => {
    const dir = mkdtempSync(join(tmpdir(), "caute-"));
    writeFileSync(join(dir, "notes.txt"), "kelp");
    const s = server(answer({ id: "f" }, 202));
    await save(s.api, { file: join(dir, "notes.txt") }, { spaceId: "s1" }, "k");
    const form = s.sent[0].init.body as FormData;
    expect((form.get("file") as File).name).toBe("notes.txt");
    expect(JSON.parse(String(form.get("metadata")))).toMatchObject({ source: "api", space_id: "s1" });
    expect(s.sent[0].headers["Content-Type"]).toBeUndefined();
    await expect(save(s.api, { file: dir }, {}, "k")).rejects.toThrow("couldn't be read");
  });

  it("knows a page from words", () => {
    expect(thingOf(" https://example.com/a ")).toEqual({ url: "https://example.com/a" });
    expect(thingOf("see https://example.com")).toEqual({ text: "see https://example.com" });
    expect(thingOf("  \n")).toBeNull();
    expect(isAddress("https://")).toBe(false);
    expect(isAddress("file:///etc/passwd")).toBe(false);
  });

  it("keeps one key for one thing until it changes", () => {
    let n = 0;
    const key = keyKeeper(() => `k${++n}`);
    expect([key({ a: 1 }), key({ a: 2 }), key({ a: 1 })]).toEqual(["k1", "k2", "k1"]);
  });

  it("writes a note on a card, or of its own", async () => {
    const s = server(answer({ id: "n" }, 201), answer({ id: "n" }, 201));
    await writeNote(s.api, "Why", { itemId: "c1" }, "k");
    await writeNote(s.api, "Alone", { spaceId: "s" }, "k");
    expect(s.body(0)).toMatchObject({ body: "Why", annotates: { item_id: "c1" } });
    expect(s.body(1)).toEqual({ body: "Alone", space_id: "s", context: { source_app: "raycast" } });
  });
});

describe("finding", () => {
  it("searches, and offers only spaces it may save in, from every page of them", async () => {
    const s = server(
      answer({ results: [{ item: { id: "a" } }] }),
      answer({
        data: [
          { id: "1", access: "write" },
          { id: "2", access: "read" },
        ],
        next_cursor: "n&x",
      }),
      answer({ data: [{ id: "3", access: "write" }], next_cursor: null }),
    );
    expect(await search(s.api, "kelp")).toHaveLength(1);
    expect((await spacesToSaveIn(s.api)).map((x) => x.id)).toEqual(["1", "3"]);
    expect(s.sent[2].url).toContain("cursor=n%26x");
  });

  it("shows a saved passage as words, never as Markdown that could fetch something", () => {
    const shown = plain("Look ![x](https://track.example/p.png) and <img src=x>\nhere\n\n# Not a heading");
    expect(shown).not.toMatch(/(^|[^\\])[![\]<>#]/);
    expect(shown).toContain("here\n\n\\# Not");
  });
});
