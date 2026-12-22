import { getStats } from "../api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

type Input = {
  /**
   * The link's id, from the search-links or get-link tool.
   */
  id: string;
  /**
   * How many days back to count, 1 to 365.
   *
   * @default 30
   */
  days?: number;
};

/**
 * Click statistics for one link: people per day (clicks and QR scans counted apart), top countries, devices and referrers, the total, and bots left out. Part of the paid plan.
 */
async function tool(input: Input) {
  const days = Math.min(Math.max(Math.round(input.days ?? 30), 1), 365);
  return getStats(input.id, days);
}

export default withAccessToken(fupiAuth)(tool);
