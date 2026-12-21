import { SearchEngine, searchWeb } from "../lib/brightdata";

type Input = {
  /**
   * The search query, written the way a person would type it into a search engine.
   */
  query: string;
  /**
   * Which search engine to use: "google" or "bing". Leave empty to use the engine set in the extension preferences.
   */
  engine?: SearchEngine;
  /**
   * Two-letter ISO country code to localize results, for example "us", "de" or "jp". Most reliable with Google; Bing with a country can take over a minute. Leave empty for default results.
   */
  country?: string;
  /**
   * Zero-based results page. 0 is the first page of results, 1 the second page.
   */
  page?: number;
};

/**
 * Search Google or Bing with Bright Data and return the organic results (title, link and description).
 * Use it to find current information or the right URLs, then use read-page to read a result in full.
 * Results with a displayLink have a Google redirect as their link: it opens in a browser, but read-page cannot read it.
 * If the chosen engine is unavailable, the other engine answers and the result includes a note saying so.
 */
export default async function tool(input: Input) {
  const response = await searchWeb(input.query, {
    engine: input.engine,
    country: input.country,
    page: input.page,
  });
  return { query: input.query, ...response };
}
