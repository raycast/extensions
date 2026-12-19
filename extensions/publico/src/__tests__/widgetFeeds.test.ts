import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.mock is hoisted above every const, so the shared mocks go through
// vi.hoisted (see preferences.test.ts for the same pattern).
const {
  fetchLatestHeadlines,
  fetchTopNews,
  fetchSection,
  searchArticlesByTag,
} = vi.hoisted(() => ({
  fetchLatestHeadlines: vi.fn(async () => []),
  fetchTopNews: vi.fn(async () => []),
  fetchSection: vi.fn(async () => []),
  searchArticlesByTag: vi.fn(async () => []),
}));

vi.mock("../api/client", () => ({
  fetchLatestHeadlines,
  fetchTopNews,
  fetchSection,
  searchArticlesByTag,
}));

import { resolveTopicFeed, resolveWidgetFeed } from "../widgetFeeds";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resolveWidgetFeed", () => {
  it("maps latest to the latest feed at the widget's 12 items", async () => {
    const feed = resolveWidgetFeed("latest");
    expect(feed).toMatchObject({
      feed: "latest",
      label: "Latest",
      command: "view-latest-news",
      commandTitle: "Browse Latest",
      webUrl: "https://www.publico.pt/ultimas",
    });
    await feed.fetch();
    expect(fetchLatestHeadlines).toHaveBeenCalledWith(12);
  });

  it("maps popular to the top news feed at the widget's 12 items", async () => {
    const feed = resolveWidgetFeed("popular");
    expect(feed).toMatchObject({
      feed: "popular",
      label: "Popular",
      command: "view-popular-news",
      commandTitle: "Browse Popular",
      webUrl: "https://www.publico.pt/populares",
    });
    await feed.fetch();
    expect(fetchTopNews).toHaveBeenCalledWith(12);
  });

  it("maps a registry slug to its section feed, command and title", async () => {
    const feed = resolveWidgetFeed("desporto");
    expect(feed).toMatchObject({
      feed: "desporto",
      label: "Sports",
      command: "section-desporto",
      commandTitle: "Browse Sports",
      webTitle: "Open Sports in Browser",
      emptyTitle: "No Sports Articles Right Now",
      webUrl: "https://www.publico.pt/desporto",
    });
    await feed.fetch();
    expect(fetchSection).toHaveBeenCalledWith("desporto", 12);
  });

  it("falls back to latest for a slug no longer in the registry", async () => {
    // A saved preference outlives a removed section; launching
    // `section-<removed>` would fail, so the card behaves as Latest.
    const feed = resolveWidgetFeed("no-such-section");
    expect(feed).toMatchObject({
      feed: "latest",
      label: "Latest",
      command: "view-latest-news",
      commandTitle: "Browse Latest",
      webUrl: "https://www.publico.pt/ultimas",
    });
    await feed.fetch();
    expect(fetchLatestHeadlines).toHaveBeenCalled();
    expect(fetchSection).not.toHaveBeenCalled();
  });

  it("falls back to latest for an empty value", () => {
    expect(resolveWidgetFeed("")).toMatchObject({ feed: "latest" });
  });
});

describe("resolveTopicFeed", () => {
  it("searches the topic at the widget's 12 items", async () => {
    await resolveTopicFeed("Cinema").fetch();
    expect(searchArticlesByTag).toHaveBeenCalledWith("Cinema", 12);
  });

  it("opens Search News with the topic filled in", () => {
    expect(resolveTopicFeed("Cinema")).toMatchObject({
      label: "Cinema",
      command: "search-news",
      commandTitle: "Search News",
      commandContext: { query: "Cinema" },
    });
  });

  it("links to the same search on publico.pt", () => {
    expect(resolveTopicFeed("inteligência artificial")).toMatchObject({
      webTitle: "Search on Público.pt",
      webUrl:
        "https://www.publico.pt/pesquisa?query=intelig%C3%AAncia%20artificial",
    });
  });

  it("names the topic when Público has none by that name", () => {
    expect(resolveTopicFeed("Cinemma")).toMatchObject({
      emptyTitle: 'No Topic Called "Cinemma"',
      emptySubtitle: "Click to search on publico.pt",
      webFirstWhenEmpty: true,
    });
  });

  it("ignores spaces around the topic", async () => {
    const feed = resolveTopicFeed("  Cinema ");
    expect(feed.label).toBe("Cinema");
    await feed.fetch();
    expect(searchArticlesByTag).toHaveBeenCalledWith("Cinema", 12);
  });

  it("never shares a cache key with a feed of the same name", () => {
    // Both widgets keep their headlines in the same cache, keyed by `feed`.
    for (const name of ["latest", "popular", "desporto"]) {
      expect(resolveTopicFeed(name).feed).not.toBe(
        resolveWidgetFeed(name).feed,
      );
    }
  });
});
