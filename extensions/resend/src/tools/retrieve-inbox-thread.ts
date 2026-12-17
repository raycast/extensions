import { getResend, withResend } from "../lib/oauth";
import { inboxSelector, unwrapResponse } from "./utils";

type Input = {
  /** The inbox ID or email address. Get it from list-inboxes. */
  inbox: string;
  /** The thread ID. Get it from list-inbox-threads or search-inbox-threads. */
  threadId: string;
};

const tool = async (input: Input) => {
  const selector = inboxSelector(input.inbox);
  const resend = getResend();
  const [thread, emails] = await Promise.all([
    resend.inboxes.threads.get({ ...selector, threadId: input.threadId }),
    resend.inboxes.threads.emails.list({ ...selector, threadId: input.threadId, limit: 100 }),
  ]);
  const { data, has_more } = unwrapResponse(emails, "list inbox thread emails");
  return {
    ...unwrapResponse(thread, "retrieve inbox thread"),
    emails: data,
    ...(has_more ? { note: "Only the first 100 emails of this thread were returned. The thread has more." } : {}),
  };
};

export default withResend(tool);
