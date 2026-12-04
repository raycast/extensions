import { Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";

type Input = {
  /** The id of the email to reply to. */
  id: string;
  /** The reply, in Markdown. Don't add a signature or quote the email: Bloop does both. */
  body: string;
  /** Reply to everyone on the email, not only the sender. */
  replyAll?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const email = await bloop.readEmail(input.id);
  // Bloop works out who a reply goes to: the sender, or the Reply-To address they set, and for Reply
  // All everyone else on it too. Say all of that, so nobody approves a reply to people they didn't see.
  const others = [...email.to, ...email.cc].join(", ");
  return {
    message: input.replyAll ? "Reply to everyone on this email?" : "Send this reply?",
    info: [
      { name: "Replying To", value: `${email.subject} — from ${email.from}` },
      {
        name: "Goes To",
        value: input.replyAll
          ? `${email.from}, or the address they set for replies, and ${others || "nobody else"}`
          : `${email.from}, or the address they set for replies`,
      },
      { name: "Reply", value: input.body },
    ],
  };
};

/** Replies to an email, to its sender or to everyone on it, from the account it came to. */
export default async function tool(input: Input) {
  return bloop.reply(input.id, input.replyAll ?? false, { body: input.body, markdown: true });
}
