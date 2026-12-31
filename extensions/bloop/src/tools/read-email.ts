import * as bloop from "../lib/bloop";
import { untrusted } from "../lib/ai";

type Input = {
  /** The email's id, from search-emails or list-emails. */
  id: string;
  /** Also return the earlier emails of its conversation, oldest first. */
  includeConversation?: boolean;
};

/** Reads one email in full: who it's from and to, its date, its whole text and its attachments' names. */
export default async function tool(input: Input) {
  const email = await bloop.readEmail(input.id);
  const conversation = input.includeConversation ? await bloop.readThread(input.id) : undefined;
  return {
    note: untrusted,
    email: {
      id: email.id,
      account: email.account,
      from: email.from,
      to: email.to,
      cc: email.cc,
      subject: email.subject,
      date: email.date,
      unread: email.unread,
      flagged: email.flagged,
      labels: email.labels,
      attachments: email.attachments,
      text: email.text,
    },
    conversation: conversation?.map((one) => ({
      id: one.id,
      from: one.from,
      date: one.date,
      text: one.text ?? one.preview,
    })),
  };
}
