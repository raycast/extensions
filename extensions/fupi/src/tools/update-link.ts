import { Tool } from "@raycast/api";
import { getLink, updateLink } from "../api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

type Input = {
  /**
   * The link's id, from the search-links or get-link tool.
   */
  id: string;
  /**
   * A new destination, a full http or https address. Paid feature.
   */
  url?: string;
  /**
   * A new ending. The old short link stops working. Paid feature.
   */
  key?: string;
  /**
   * A new private note. An empty string clears it.
   */
  note?: string;
  /**
   * "disabled" turns the link off so it stops forwarding; "active" turns it back on.
   */
  status?: "active" | "disabled";
};

// The confirmation reads the link by the same id the tool changes, so it
// always names the link that will actually change.
export const confirmation: Tool.Confirmation<Input> = withAccessToken(fupiAuth)(
  async (input: Input) => {
    const link = await getLink(input.id);
    const info = [{ name: "Link", value: link.short_url }];
    if (input.url !== undefined)
      info.push({ name: "New Destination", value: input.url });
    if (input.key !== undefined)
      info.push({ name: "New Ending", value: input.key });
    if (input.note !== undefined)
      info.push({ name: "New Note", value: input.note || "(none)" });
    if (input.status !== undefined)
      info.push({
        name: "Status",
        value: input.status === "active" ? "On" : "Off",
      });
    return { message: "Change this short link?", info };
  },
);

/**
 * Changes a Fupi short link: its destination, ending, note, or whether it is on. Only the fields given change.
 */
async function tool(input: Input) {
  const { id, url, key, note, status } = input;
  return updateLink(id, { url, key, note, status });
}

export default withAccessToken(fupiAuth)(tool);
