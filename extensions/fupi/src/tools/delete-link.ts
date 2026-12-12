import { Action, Tool } from "@raycast/api";
import { deleteLink } from "../api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

type Input = {
  /**
   * The link's id, from the search-links or get-link tool.
   */
  id: string;
  /**
   * The short link being deleted, like https://fupi.to/launch, shown to the user when they confirm.
   */
  shortUrl: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  style: Action.Style.Destructive,
  message:
    "Delete this short link? It stops working at once and cannot be undone.",
  info: [{ name: "Link", value: input.shortUrl }],
});

/**
 * Deletes a Fupi short link for good. To stop a link without losing it, use update-link with status "disabled" instead.
 */
async function tool(input: Input) {
  await deleteLink(input.id);
  return { deleted: input.shortUrl };
}

export default withAccessToken(fupiAuth)(tool);
