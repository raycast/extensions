import { Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";
import { parseTime, when } from "../lib/ai";

type Input = {
  /** Who it goes to: email addresses, separated by commas. */
  to: string;
  /** Who's copied, separated by commas. */
  cc?: string;
  /** Who's copied without the others seeing, separated by commas. */
  bcc?: string;
  /** The subject line of the email. */
  subject: string;
  /** The message, in Markdown. Don't add a signature: Bloop adds the person's own. */
  body: string;
  /** Which of the person's addresses it's from, from list-accounts. Leave out for their usual one. */
  from?: string;
  /** To send it later instead of now: a date and time in ISO 8601, like "2026-12-04T09:00:00+05:30". */
  sendAt?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: input.sendAt ? "Schedule this email?" : "Send this email?",
  info: [
    { name: "To", value: input.to },
    { name: "Cc", value: input.cc },
    { name: "Bcc", value: input.bcc },
    { name: "From", value: input.from },
    { name: "Subject", value: input.subject },
    { name: "Sends", value: input.sendAt ? when(input.sendAt) : undefined },
    { name: "Message", value: input.body },
  ],
});

/** Sends a new email through Bloop, now or at a later time, from one of the person's accounts. */
export default async function tool(input: Input) {
  return bloop.send({ ...input, sendAt: input.sendAt ? parseTime(input.sendAt) : undefined, markdown: true });
}
