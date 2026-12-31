import { listLinks } from "../api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

type Input = {
  /**
   * Words to find in the link's ending, destination, note or tags. Leave empty to get the newest links.
   */
  query?: string;
  /**
   * Only links with exactly this tag (case ignored), like "client: Acme". Use it when the user asks for links with a tag.
   */
  tag?: string;
  /**
   * How many links to return, newest first. 1 to 100.
   *
   * @default 25
   */
  limit?: number;
};

/**
 * Finds the user's Fupi short links, newest first, with each link's id, short_url, destination url, note, tags, status (active, disabled or blocked), whether it is locked, and total clicks.
 */
async function tool(input: Input) {
  const limit = Math.min(Math.max(Math.round(input.limit ?? 25), 1), 100);
  const page = await listLinks(
    input.query?.trim() ?? "",
    undefined,
    limit,
    input.tag?.trim() || undefined,
  );
  return { links: page.data, more: page.next_cursor !== null };
}

export default withAccessToken(fupiAuth)(tool);
