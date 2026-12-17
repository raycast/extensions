import { Tool } from "@raycast/api";
import { getResend, withResend } from "../lib/oauth";
import { inboxSelector, unwrapResponse } from "./utils";

type Input = {
  /** The inbox ID or email address. Get it from list-inboxes. */
  inbox: string;
  /** The thread ID. Get it from list-inbox-threads or search-inbox-threads. */
  threadId: string;
  /** The ID of the email being replied to. Get it from retrieve-inbox-thread; usually the latest inbound email. */
  emailId: string;
  /** Plain-text reply body. */
  text: string;
  /** Reply to every original recipient instead of only the sender. */
  replyAll?: boolean;
  /** A unique key per reply. Reuse it only when retrying the same reply. */
  idempotencyKey?: string;
};

const tool = async (input: Input) => {
  const text = input.text.trim();
  if (!text) throw new Error("The reply body cannot be empty");

  const response = await getResend().inboxes.threads.emails.reply(
    {
      ...inboxSelector(input.inbox),
      threadId: input.threadId,
      emailId: input.emailId,
      text,
      ...(input.replyAll ? { replyAll: true } : {}),
    },
    input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {},
  );
  return unwrapResponse(response, "reply to inbox email");
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  title: input.replyAll ? "Reply All" : "Reply",
  message: "Send this reply from the inbox?",
  info: [
    { name: "Inbox", value: input.inbox },
    { name: "Thread ID", value: input.threadId },
    { name: "Body", value: input.text },
  ],
});

export default withResend(tool);
