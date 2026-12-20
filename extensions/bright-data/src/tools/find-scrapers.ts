import { findScrapers } from "../lib/brightdata";

type Input = {
  /**
   * A site and the kind of data needed, for example "amazon products", "youtube videos", "zillow" or "reddit posts".
   */
  query: string;
};

/**
 * Find Bright Data pre-built scrapers (1,200+ sites) that return structured JSON for a site or data type.
 * Returns each scraper's datasetId, name and domain. Pass the datasetId to run-scraper.
 */
export default async function tool(input: Input) {
  const scrapers = await findScrapers(input.query);
  return {
    query: input.query,
    scrapers,
    note: scrapers.length
      ? "Pick the scraper whose name matches the page type of the user's URLs."
      : "No scraper matches. Use read-page to read the page as Markdown instead.",
  };
}
