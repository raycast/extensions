import { Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";

type Input = {
  /** The id of the email to reply to, from search-emails or list-emails. */
  id: string;
  /** The reply, in Markdown. Don't add a signature or quote the email: Bloop does both. */
  body: string;
  /** Reply to everyone on the email, not only the sender. */
  replyAll?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const email = await bloop.readEmail(input.id);
  return {
    message: input.replyAll ? "Open a reply to everyone as a draft in Bloop?" : "Open this reply as a draft in Bloop?",
    info: [
      { name: "Replying To", value: `${email.subject} — from ${email.from}` },
      { name: "Reply", value: input.body },
      { name: "Sent", value: "No: it opens in Bloop, showing who it goes to, for you to check and send" },
    ],
  };
};

/**
 * Writes a reply to an email, to its sender or to everyone on it, and opens it as a draft in Bloop.
 * Nothing is sent: the person sees exactly who it goes to there, and sends it themselves.
 */
export default async function tool(input: Input) {
  return bloop.draft({ body: input.body, markdown: true }, { id: input.id, all: input.replyAll ?? false });
}
