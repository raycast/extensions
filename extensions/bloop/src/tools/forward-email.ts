import { Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";

type Input = {
  /** The id of the email to forward. */
  id: string;
  /** Who it goes to: email addresses, separated by commas. */
  to: string;
  /** A note above the forwarded email, in Markdown. */
  note?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const email = await bloop.readEmail(input.id);
  return {
    message: "Forward this email?",
    info: [
      { name: "To", value: input.to },
      { name: "Email", value: `${email.subject} — from ${email.from}` },
      { name: "Note", value: input.note },
    ],
  };
};

/** Forwards an email, with its attachments and an optional note. */
export default async function tool(input: Input) {
  return bloop.forward(input.id, { to: input.to, body: input.note, markdown: true });
}
