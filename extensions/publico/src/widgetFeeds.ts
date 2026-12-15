import {
  fetchLatestHeadlines,
  fetchSection,
  fetchTopNews,
  searchArticlesByTag,
} from "./api/client";
import { Article } from "./api/type";
import { SECTIONS } from "./sections";
import { publicoSearchUrl } from "./utils/searchUrl";

/** Dropdown values that are not section slugs. Mirrored in generate-sections.mjs. */
export const LATEST_FEED = "latest";
export const POPULAR_FEED = "popular";

/** Público's website; each feed has a page under it. */
export const PUBLICO_HOME = "https://www.publico.pt";

/** A widget card holds at most 12 list items. */
export const WIDGET_ITEM_LIMIT = 12;

export interface WidgetFeed {
  /** What the card shows, and the key its headlines are cached under. */
  feed: string;
  /** The section or topic, e.g. "Sports" or "Cinema". */
  label: string;
  /** The command the card opens, e.g. `section-desporto`. */
  command: string;
  /** That command's name for the reader, e.g. "Browse Sports". */
  commandTitle: string;
  /** Handed to the command, e.g. the topic `Search News` starts from. */
  commandContext?: { query: string };
  /** The feed's page on publico.pt, e.g. `https://www.publico.pt/desporto`. */
  webUrl: string;
  /** The action that opens `webUrl`. */
  webTitle: string;
  /** What the card says when the feed has no articles. */
  emptyTitle: string;
  emptySubtitle: string;
  /** Whether clicking an empty card opens `webUrl` instead of the command. */
  webFirstWhenEmpty?: boolean;
  fetch: () => Promise<Article[]>;
}

/** A feed with its own Browse command and its own page on publico.pt. */
function browseFeed(
  feed: string,
  label: string,
  command: string,
  path: string,
  fetch: () => Promise<Article[]>,
): WidgetFeed {
  return {
    feed,
    label,
    command,
    commandTitle: `Browse ${label}`,
    webUrl: `${PUBLICO_HOME}/${path}`,
    webTitle: `Open ${label} in Browser`,
    emptyTitle: `No ${label} Articles Right Now`,
    emptySubtitle: "Check back soon.",
    fetch,
  };
}

/**
 * Map the widget's `feed` preference to what the card needs. An unknown value,
 * such as a section removed after the user picked it, falls back to Latest.
 */
export function resolveWidgetFeed(feed: string): WidgetFeed {
  if (feed === POPULAR_FEED) {
    return browseFeed(
      POPULAR_FEED,
      "Popular",
      "view-popular-news",
      "populares",
      () => fetchTopNews(WIDGET_ITEM_LIMIT),
    );
  }
  const section = SECTIONS.find((s) => s.slug === feed);
  if (section) {
    return browseFeed(
      section.slug,
      section.title,
      `section-${section.slug}`,
      section.slug,
      () => fetchSection(section.slug, WIDGET_ITEM_LIMIT),
    );
  }
  return browseFeed(LATEST_FEED, "Latest", "view-latest-news", "ultimas", () =>
    fetchLatestHeadlines(WIDGET_ITEM_LIMIT),
  );
}

/**
 * What the topic widget's card needs for the topic the user typed. Topics are
 * matched as in `Search News`, so one that works there works here.
 */
export function resolveTopicFeed(typed: string): WidgetFeed {
  const topic = typed.trim();
  return {
    // Both widgets share one cache, so a topic typed as "latest" must not be
    // filed under the Latest feed.
    feed: `topic:${topic}`,
    label: topic,
    command: "search-news",
    commandTitle: "Search News",
    commandContext: { query: topic },
    webUrl: publicoSearchUrl(topic),
    webTitle: "Search on Público.pt",
    emptyTitle: `No Topic Called "${topic}"`,
    emptySubtitle: "Click to search on publico.pt",
    webFirstWhenEmpty: true,
    fetch: () => searchArticlesByTag(topic, WIDGET_ITEM_LIMIT),
  };
}
