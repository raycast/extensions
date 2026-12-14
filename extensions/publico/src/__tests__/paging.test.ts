import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLatestHeadlines } from "../api/client";

const LATEST = "https://www.publico.pt/api/list/ultimas";

const items = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: from + i,
    titulo: `Article ${from + i}`,
    url: `/${from + i}`,
  }));

type Reply = unknown[] | { status: number };

// Answers each URL from a table, so a test shows exactly which requests the
// client makes. A URL missing from the table is an empty list.
function serve(replies: Record<string, Reply>) {
  const requested: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    requested.push(url);
    const reply = replies[url] ?? [];
    if (!Array.isArray(reply)) {
      return { ok: false, status: reply.status, statusText: "Error" };
    }
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => reply,
    };
  });
  return requested;
}

const ids = (articles: Array<{ id?: unknown }>) => articles.map((a) => a.id);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("latest headlines past the first page", () => {
  it("asks for one page when one page is enough", async () => {
    const requested = serve({ [LATEST]: items(1, 10) });
    await expect(fetchLatestHeadlines(10)).resolves.toHaveLength(10);
    expect(requested).toEqual([LATEST]);
  });

  it("fetches more pages until it has the number asked for", async () => {
    const requested = serve({
      [LATEST]: items(1, 10),
      [`${LATEST}?page=2`]: items(11, 10),
      [`${LATEST}?page=3`]: items(21, 10),
      [`${LATEST}?page=4`]: items(31, 10),
    });
    const articles = await fetchLatestHeadlines(25);
    expect(ids(articles)).toEqual(ids(items(1, 25)));
    expect(requested).toEqual([LATEST, `${LATEST}?page=2`, `${LATEST}?page=3`]);
  });

  it("drops a story repeated across pages", async () => {
    // A story published between two requests pushes the last one of page 1
    // onto page 2. Two rows with one id break the list.
    serve({
      [LATEST]: items(1, 10),
      [`${LATEST}?page=2`]: items(10, 10),
      [`${LATEST}?page=3`]: items(20, 10),
    });
    expect(ids(await fetchLatestHeadlines(25))).toEqual(ids(items(1, 25)));
  });

  it("stops when a page brings nothing new", async () => {
    // What happens if Público goes back to ignoring `page`.
    const requested = serve({
      [LATEST]: items(1, 10),
      [`${LATEST}?page=2`]: items(1, 10),
    });
    await expect(fetchLatestHeadlines(50)).resolves.toHaveLength(10);
    expect(requested).toHaveLength(2);
  });

  it("never asks for more than five pages", async () => {
    const replies: Record<string, Reply> = { [LATEST]: items(1, 1) };
    for (let page = 2; page <= 20; page++) {
      replies[`${LATEST}?page=${page}`] = items(page, 1);
    }
    const requested = serve(replies);
    await fetchLatestHeadlines(50);
    expect(requested).toHaveLength(5);
  });

  it("keeps the first page when a later one fails", async () => {
    serve({ [LATEST]: items(1, 10), [`${LATEST}?page=2`]: { status: 500 } });
    await expect(fetchLatestHeadlines(25)).resolves.toHaveLength(10);
  });

  it("reports a failure of the first page", async () => {
    serve({ [LATEST]: { status: 500 } });
    await expect(fetchLatestHeadlines(25)).rejects.toThrow("HTTP 500");
  });
});
