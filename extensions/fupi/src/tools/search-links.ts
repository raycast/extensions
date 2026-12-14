import { listLinks } from "../api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

type Input = {
  /**
   * Words to find in the link's ending, destination or note. Leave empty to get the newest links.
   */
  query?: string;
  /**
   * How many links to return, newest first. 1 to 100.
   *
   * @default 25
   */
  limit?: number;
};

/**
 * Finds the user's Fupi short links, newest first, with each link's id, short_url, destination url, note, status (active, disabled or blocked) and total clicks.
 */
async function tool(input: Input) {
  const limit = Math.min(Math.max(Math.round(input.limit ?? 25), 1), 100);
  const page = await listLinks(input.query?.trim() ?? "", undefined, limit);
  return { links: page.data, more: page.next_cursor !== null };
}

export default withAccessToken(fupiAuth)(tool);
