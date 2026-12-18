import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchArticlePage } from "../api/client";

const URL_OK = "https://www.publico.pt/2026/12/12/mundo/noticia/a-1";
const respond = (body: string, init?: ResponseInit) =>
  vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(body, { status: 200, ...init }));

afterEach(() => vi.restoreAllMocks());

describe("fetchArticlePage", () => {
  it("asks for the page as any signed-out visitor", async () => {
    const fetch = respond("<html>ok</html>");
    expect(await fetchArticlePage(URL_OK)).toBe("<html>ok</html>");
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(URL_OK);
    expect(init).toMatchObject({ credentials: "omit" });
    const headers = new Headers(init?.headers);
    expect(headers.get("accept")).toBe("text/html");
    expect(headers.has("cookie")).toBe(false);
  });

  it("refuses any address that is not on publico.pt, without a request", async () => {
    const fetch = respond("");
    for (const url of [
      "https://example.com/a",
      "https://publico.pt.example.com/a",
      "http://www.publico.pt/a",
      "not a url",
    ]) {
      await expect(fetchArticlePage(url)).rejects.toThrow("not on publico.pt");
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("never reads the search page, which robots.txt disallows", async () => {
    const fetch = respond("");
    await expect(
      fetchArticlePage("https://www.publico.pt/pesquisa?query=a"),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports the firewall's empty 202 as a block", async () => {
    respond("", {
      status: 202,
      headers: { "x-amzn-waf-action": "challenge" },
    });
    await expect(fetchArticlePage(URL_OK)).rejects.toMatchObject({
      shortMessage: "Público only opens this page in a browser right now.",
    });
  });

  it("reports an HTTP error", async () => {
    respond("gone", { status: 404 });
    await expect(fetchArticlePage(URL_OK)).rejects.toMatchObject({
      shortMessage: "Público returned HTTP 404.",
    });
  });
});
