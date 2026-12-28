import { Tool } from "@raycast/api";
import { runScraper } from "../lib/brightdata";

type Input = {
  /**
   * The datasetId of the scraper, as returned by find-scrapers. It starts with "gd_".
   */
  datasetId: string;
  /**
   * Between 1 and 5 full page URLs for this scraper's site, for example Amazon product URLs for an Amazon products scraper.
   */
  urls: string[];
  /**
   * The scraper's name as returned by find-scrapers, shown to the user when confirming the run.
   */
  scraperName?: string;
};

const MAX_URLS = 5;

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Run the ${input.scraperName ?? input.datasetId} scraper? Each URL is billed as one record.`,
  info: input.urls.slice(0, MAX_URLS).map((url, index) => ({ name: `URL ${index + 1}`, value: url })),
});

/**
 * Run a Bright Data pre-built scraper on up to 5 URLs and return structured JSON records.
 * Some sites take a few minutes: if the result has status "running", call get-scraper-results with its snapshotId.
 */
export default async function tool(input: Input) {
  const urls = input.urls.slice(0, MAX_URLS);
  const result = await runScraper(input.datasetId, urls);
  return { datasetId: input.datasetId, urls, ...result };
}
