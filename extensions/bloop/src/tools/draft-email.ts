import * as bloop from "../lib/bloop";

type Input = {
  /** Who it goes to, separated by commas. */
  to?: string;
  subject?: string;
  /** The message, in Markdown. */
  body: string;
  /** To draft a reply instead: the id of the email it answers. */
  replyToId?: string;
  /** With replyToId: reply to everyone on it. */
  replyAll?: boolean;
};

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
