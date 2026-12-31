import { Tool } from "@raycast/api";
import { getLink, isLockedError, updateLink } from "../api";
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
  /**
   * The link's new tags. This replaces all its tags, so to add one, send the link's current tags plus the new one. An empty list removes them all.
   */
  tags?: string[];
  /**
   * Only for a locked link (locked: true), when changing its url, key or status. Set it to true only after the user has said, in this conversation, that they want to change this locked link anyway. Never set it on your own. A new note or tags never need it.
   */
  confirm_locked?: boolean;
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
    if (input.tags !== undefined)
      info.push({
        name: "New Tags",
        value: input.tags.length ? input.tags.join(", ") : "(none)",
      });
    const lockedChange =
      link.locked &&
      input.confirm_locked === true &&
      [input.url, input.key, input.status].some((v) => v !== undefined);
    if (lockedChange) info.push({ name: "Locked", value: "Yes" });
    return {
      message: lockedChange
        ? "This link is locked so it is not changed by accident. Change it anyway?"
        : "Change this short link?",
      info,
    };
  },
);

/**
 * Changes a Fupi short link: its destination, ending, note, tags, or whether it is on. Only the fields given change. A locked link's destination, ending or status only change with confirm_locked, after the user agrees; if the result says locked, ask the user before trying again.
 */
async function tool(input: Input) {
  const { id, url, key, note, status, tags, confirm_locked } = input;
  try {
    return await updateLink(
      id,
      { url, key, note, status, tags },
      confirm_locked === true,
    );
  } catch (e) {
    if (!isLockedError(e)) throw e;
    return {
      changed: false,
      locked: true,
      reason:
        "This link is locked, so its destination, ending and status are kept from accidental changes (it may be on an invoice or printed). Nothing was changed. Ask the user whether to change it anyway; only if they say yes, call update-link again with confirm_locked true.",
    };
  }
}

export default withAccessToken(fupiAuth)(tool);
