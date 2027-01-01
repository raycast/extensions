import { Action, Tool } from "@raycast/api";
import { deleteLink, getLink, isLockedError } from "../api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

type Input = {
  /**
   * The link's id, from the search-links or get-link tool.
   */
  id: string;
  /**
   * Only for a locked link (locked: true). Set it to true only after the user has said, in this conversation, that they want to delete this locked link anyway. Never set it on your own.
   */
  confirm_locked?: boolean;
};

// The confirmation reads the link by the same id the tool deletes, so it
// always names the link that will actually go.
export const confirmation: Tool.Confirmation<Input> = withAccessToken(fupiAuth)(
  async (input: Input) => {
    const link = await getLink(input.id);
    const info = [
      { name: "Link", value: link.short_url },
      { name: "Goes To", value: link.url },
    ];
    if (link.locked) info.push({ name: "Locked", value: "Yes" });
    return {
      style: Action.Style.Destructive,
      message: link.locked
        ? "This link is locked so it is not deleted by accident. Delete it anyway? It stops working at once and cannot be undone."
        : "Delete this short link? It stops working at once and cannot be undone.",
      info,
    };
  },
);

const LOCKED = {
  deleted: false,
  locked: true,
  reason:
    "This link is locked, so it is kept from being deleted by accident (it may be on an invoice or printed). Nothing was deleted. Ask the user whether to delete it anyway; only if they say yes, call delete-link again with confirm_locked true.",
};

/**
 * Deletes a Fupi short link for good. To stop a link without losing it, use update-link with status "disabled" instead. A locked link is only deleted with confirm_locked, after the user agrees; if the result says locked, ask the user before trying again.
 */
async function tool(input: Input) {
  const link = await getLink(input.id);
  const confirmed = input.confirm_locked === true;
  if (link.locked && !confirmed) return LOCKED;
  try {
    await deleteLink(link.id, confirmed);
  } catch (e) {
    // Locked after it was read.
    if (isLockedError(e)) return LOCKED;
    throw e;
  }
  return { deleted: link.short_url };
}

export default withAccessToken(fupiAuth)(tool);
