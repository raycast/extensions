import { listIncidents } from "../lib/ai";
import { getClient, getPreferences } from "../lib/raycast";

type Input = {
  /**
   * Set to true to return only unresolved incidents, for example to answer "is anything on fire?".
   */
  activeOnly?: boolean;
  /**
   * How many of the most recent incidents to return, from 1 to 25. Defaults to 10.
   */
  limit?: number;
};

/**
 * Lists the user's Uptimely incidents, newest first, with their state, severity and affected monitors.
 */
export default async function tool(input: Input) {
  return listIncidents(getClient(), { activeOnly: input.activeOnly, limit: input.limit }, getPreferences().projectSlug);
}
