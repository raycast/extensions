import * as bloop from "../lib/bloop";
import { brief, limit } from "../lib/ai";

type Input = {
  /** Which mailbox. Defaults to "inbox". */
  mailbox?: "inbox" | "flagged" | "snoozed" | "sent" | "drafts" | "archive" | "spam" | "all";
  /** Only unread emails. */
  unreadOnly?: boolean;
  /** One account's email address, from list-accounts. Leave out for every account. */
  account?: string;
  /** How many emails at most, 1 to 50. Defaults to 20. */
  limit?: number;
};

/**
 * Lists the newest emails in a mailbox, every account's or one, newest first: the inbox, unread mail,
 * flagged, snoozed, sent, drafts, archive, spam or all mail. Each email has an id for the other tools.
 */
export default async function tool(input: Input) {
  const emails = await bloop.listEmails({
    mailbox: input.mailbox ?? "inbox",
    unread: input.unreadOnly,
    account: input.account,
    limit: limit(input.limit),
  });
  return emails.map(brief);
}
