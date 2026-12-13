import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.mock is hoisted above every const, so the shared mocks go through
// vi.hoisted (see preferences.test.ts for the same pattern).
const { fetchLatestHeadlines, fetchTopNews, fetchSection } = vi.hoisted(() => ({
  fetchLatestHeadlines: vi.fn(async () => []),
  fetchTopNews: vi.fn(async () => []),
  fetchSection: vi.fn(async () => []),
}));

vi.mock("../api/client", () => ({
  fetchLatestHeadlines,
  fetchTopNews,
  fetchSection,
}));

import { resolveWidgetFeed } from "../widgetFeeds";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resolveWidgetFeed", () => {
  it("maps latest to the latest feed and command", async () => {
    const feed = resolveWidgetFeed("latest");
    expect(feed).toMatchObject({
      feed: "latest",
      label: "Latest",
      browseCommand: "view-latest-news",
      webUrl: "https://www.publico.pt/ultimas",
    });
    await feed.fetch();
    expect(fetchLatestHeadlines).toHaveBeenCalledWith();
  });

  it("maps popular to the top news feed at the widget's 12 items", async () => {
    const feed = resolveWidgetFeed("popular");
    expect(feed).toMatchObject({
      feed: "popular",
      label: "Popular",
      browseCommand: "view-popular-news",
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
      browseCommand: "section-desporto",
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
      browseCommand: "view-latest-news",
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
