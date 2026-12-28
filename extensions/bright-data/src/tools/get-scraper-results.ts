import { getScraperResults } from "../lib/brightdata";

type Input = {
  /**
   * The snapshotId returned by run-scraper when its status was "running". It starts with "sd_".
   */
  snapshotId: string;
};

/**
 * Check a scraper run started by run-scraper and return its records once they are ready.
 * If the status is still "running", tell the user and check again when they ask.
 */
export default async function tool(input: Input) {
  return getScraperResults(input.snapshotId);
}
