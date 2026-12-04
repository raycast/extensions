import { Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";

type Input = {
  /** Who it goes to: email addresses, separated by commas. */
  to?: string;
  /** The subject line of the email. */
  subject?: string;
  /** The message, in Markdown. Don't add a signature: Bloop adds the person's own. */
  body: string;
  /** To draft a reply instead: the id of the email it answers, from search-emails or list-emails. */
  replyToId?: string;
  /** With replyToId: reply to everyone on it. */
  replyAll?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Open this as a draft in Bloop?",
  info: [
    { name: "To", value: input.to },
    { name: "Subject", value: input.subject },
    { name: "Message", value: input.body },
    { name: "Sent", value: "No: it opens in Bloop for you to finish and send" },
  ],
});

/**
 * Opens a draft in the Bloop window for the person to review, change and send themselves. Nothing is
 * sent. Use this rather than send-email when the person wants to look it over first.
 */
export default async function tool(input: Input) {
  return bloop.draft(
    { to: input.to, subject: input.subject, body: input.body, markdown: true },
    input.replyToId ? { id: input.replyToId, all: input.replyAll ?? false } : undefined,
  );
}
