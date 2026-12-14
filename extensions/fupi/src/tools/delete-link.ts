import { Action, Tool } from "@raycast/api";
import { deleteLink, getLink } from "../api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

type Input = {
  /**
   * The link's id, from the search-links or get-link tool.
   */
  id: string;
};

// The confirmation reads the link by the same id the tool deletes, so it
// always names the link that will actually go.
export const confirmation: Tool.Confirmation<Input> = withAccessToken(fupiAuth)(
  async (input: Input) => {
    const link = await getLink(input.id);
    return {
      style: Action.Style.Destructive,
      message:
        "Delete this short link? It stops working at once and cannot be undone.",
      info: [
        { name: "Link", value: link.short_url },
        { name: "Goes To", value: link.url },
      ],
    };
  },
);

/**
 * Deletes a Fupi short link for good. To stop a link without losing it, use update-link with status "disabled" instead.
 */
async function tool(input: Input) {
  const link = await getLink(input.id);
  await deleteLink(link.id);
  return { deleted: link.short_url };
}

export default withAccessToken(fupiAuth)(tool);
