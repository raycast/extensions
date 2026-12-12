import { fetchLatestHeadlines, fetchSection, fetchTopNews } from "./api/client";
import { Article } from "./api/type";
import { SECTIONS } from "./sections";

/** Dropdown values that are not section slugs. Mirrored in generate-sections.mjs. */
export const LATEST_FEED = "latest";
export const POPULAR_FEED = "popular";

/** Público's website; each feed has a page under it. */
export const PUBLICO_HOME = "https://www.publico.pt";

/** A widget card holds at most 12 list items. */
export const WIDGET_ITEM_LIMIT = 12;

export interface WidgetFeed {
  /** The resolved dropdown value; `latest` when the saved one is unknown. */
  feed: string;
  /** Shown in action titles and empty states, e.g. "Sports". */
  label: string;
  /** The command the card opens, e.g. `section-desporto`. */
  browseCommand: string;
  /** The feed's page on publico.pt, e.g. `https://www.publico.pt/desporto`. */
  webUrl: string;
  fetch: () => Promise<Article[]>;
}

const LATEST: WidgetFeed = {
  feed: LATEST_FEED,
  label: "Latest",
  browseCommand: "view-latest-news",
  webUrl: `${PUBLICO_HOME}/ultimas`,
  // `ultimas` ignores size and always returns 10.
  fetch: () => fetchLatestHeadlines(),
};

/**
 * Map the widget's `feed` preference to what the card needs. An unknown value,
 * such as a section removed after the user picked it, falls back to Latest.
 */
export function resolveWidgetFeed(feed: string): WidgetFeed {
  if (feed === POPULAR_FEED) {
    return {
      feed: POPULAR_FEED,
      label: "Popular",
      browseCommand: "view-popular-news",
      webUrl: `${PUBLICO_HOME}/populares`,
      fetch: () => fetchTopNews(WIDGET_ITEM_LIMIT),
    };
  }
  const section = SECTIONS.find((s) => s.slug === feed);
  if (section) {
    return {
      feed: section.slug,
      label: section.title,
      browseCommand: `section-${section.slug}`,
      webUrl: `${PUBLICO_HOME}/${section.slug}`,
      fetch: () => fetchSection(section.slug, WIDGET_ITEM_LIMIT),
    };
  }
  return LATEST;
}
