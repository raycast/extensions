import { checkMonitorStatus } from "../lib/ai";
import { getClient, getPreferences } from "../lib/raycast";

type Input = {
  /**
   * A monitor name, part of a name, or part of the monitored URL or host, for example "docs" or "api.example.com".
   * Leave empty to check every monitor, for example to answer "what is down right now?".
   */
  query?: string;
};

/**
 * Checks whether the user's Uptimely monitors are up or down right now.
 * Returns each matching monitor's current status, its 30-day uptime and a link to it in Uptimely.
 */
export default async function tool(input: Input) {
  return checkMonitorStatus(getClient(), input.query, getPreferences().projectSlug);
}
