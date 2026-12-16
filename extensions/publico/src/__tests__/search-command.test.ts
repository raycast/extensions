import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { publicoSearchUrl } from "../utils/searchUrl";

const ROOT = process.cwd();
const manifest = () =>
  JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    commands: Array<{
      name: string;
      title: string;
      keywords?: string[];
      description: string;
    }>;
  };
const searchCommand = () =>
  manifest().commands.find((c) => c.name === "search-news");

describe("the search command", () => {
  it("keeps the id, so existing hotkeys and aliases survive", () => {
    expect(searchCommand()).toBeDefined();
  });

  it("is titled for what it does, which is search", () => {
    expect(searchCommand()?.title).toBe("Search News");
  });

  it("stays findable by the words people actually type", () => {
    // Raycast matches a multi-word query as a phrase, not as separate
    // keyword hits, so the old title has to be present verbatim or anyone
    // typing "browse topic" finds nothing.
    const keywords = searchCommand()?.keywords ?? [];
    for (const expected of ["browse topic", "topic", "pesquisa", "procurar"]) {
      expect(keywords).toContain(expected);
    }
  });
});

describe("the search source", () => {
  it("shows topic matches only, never Publico's fuzzy API search", () => {
    // /api/search matches words two letters apart, so "ramalho" returned
    // articles about "trabalho". Wrong results that look right are worse than
    // an honest "no topic", which hands over to publico.pt.
    const read = (...path: string[]) =>
      readFileSync(join(ROOT, "src", ...path), "utf8");
    expect(read("search-news.tsx")).toContain("searchArticlesByTag(");
    expect(read("api", "client.ts")).not.toContain("BASE_URL}/search");
  });
});

describe("the search fallback", () => {
  const source = () =>
    readFileSync(join(ROOT, "src", "search-news.tsx"), "utf8");

  it("offers Publico's own search when nothing matches", () => {
    expect(source()).toContain("publicoSearchUrl(searchText)");
    expect(publicoSearchUrl("Cinema")).toBe(
      "https://www.publico.pt/pesquisa?query=Cinema",
    );
  });

  it("percent-encodes the query", () => {
    // Real queries contain spaces and accents, such as "guerra na ucrania"
    // and "preco da habitacao". An unencoded URL would break them.
    expect(publicoSearchUrl("preço & casa")).toBe(
      "https://www.publico.pt/pesquisa?query=pre%C3%A7o%20%26%20casa",
    );
  });

  it("does not offer a blank search before anything is typed", () => {
    // The initial prompt has no query yet, so a fallback there would open an
    // empty search page.
    const text = source();
    const initial = text.indexOf('title="Search Público"');
    expect(initial).toBeGreaterThan(-1);
    const block = text.slice(initial, initial + 400);
    expect(block).not.toContain("publicoSearchUrl");
  });
});

describe("keyword coverage", () => {
  it("gives every command at least one keyword", () => {
    // Titles are English; keywords are how a Portuguese reader finds a
    // command. A command shipping with none is invisible to half its
    // audience, and nothing on screen reveals it.
    const bare = manifest()
      .commands.filter((c) => (c.keywords ?? []).length === 0)
      .map((c) => c.name);
    expect(bare).toEqual([]);
  });
});

describe("keyword accents", () => {
  it("pairs every accented keyword with an accent-free twin", () => {
    // Portuguese readers routinely type without accents. A keyword of
    // "saúde" with no "saude" is invisible to half of them, and nothing on
    // screen reveals it.
    const strip = (s: string) =>
      s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const gaps: string[] = [];
    for (const command of manifest().commands) {
      const keywords = command.keywords ?? [];
      for (const keyword of keywords) {
        const bare = strip(keyword);
        if (bare !== keyword && !keywords.includes(bare)) {
          gaps.push(`${command.name}: ${keyword} has no ${bare}`);
        }
      }
    }
    expect(gaps).toEqual([]);
  });
});
