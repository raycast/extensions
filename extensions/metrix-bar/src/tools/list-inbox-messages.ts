import { getPreferenceValues } from "@raycast/api";
import { clamp, pick } from "es-toolkit";

import { fetchInboxes, fetchInboxMessages } from "../lib/metrix";

type Input = {
  /**
   * Optional Plus inbox ID to fetch recent message metadata for. Omit to list all Plus inboxes first.
   */
  inboxId?: string;
  /**
   * Maximum number of recent messages to return when inboxId is provided (1 to 20, default 10).
   */
  limit?: number;
};

const SAFE_INBOX_FIELDS = ["id", "name", "address", "paused", "message_count", "last_received_at", "used_by"] as const;
const SAFE_MESSAGE_FIELDS = ["seq", "inbox_id", "source", "sender", "subject", "received_at", "size"] as const;

/**
 * List Metrix.Bar Plus cloud inboxes or read recent message metadata for a single inbox.
 * Never exposes webhook secrets or embedded secret URLs.
 */
export default async function tool(input: Input = {}) {
  const preferences = getPreferenceValues<Preferences>();
  const inboxes = (await fetchInboxes(preferences)).map((inbox) => pick(inbox, SAFE_INBOX_FIELDS));

  const targetId = input.inboxId?.trim();
  if (!targetId) {
    return { inboxes };
  }

  const rawLimit = input.limit !== undefined && Number.isFinite(input.limit) ? Math.trunc(input.limit) : 10;
  const limit = clamp(rawLimit, 1, 20);
  const messages = (await fetchInboxMessages(preferences, targetId, limit)).map((message) =>
    pick(message, SAFE_MESSAGE_FIELDS),
  );

  return { inboxes, messages };
}
