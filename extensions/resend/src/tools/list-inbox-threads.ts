import type { InboxMessageFolder } from "resend";
import { getResend, withResend } from "../lib/oauth";
import { compactPagination, inboxSelector, unwrapResponse } from "./utils";

type Input = {
  /** The inbox ID or email address. Get it from list-inboxes. */
  inbox: string;
  /** Only return threads in these folders. Defaults to every folder. */
  folders?: InboxMessageFolder[];
  /** Only return read (true) or unread (false) threads. */
  read?: boolean;
  /** Maximum number of threads to return. */
  limit?: number;
  /** Return threads after this cursor. */
  after?: string;
  /** Return threads before this cursor. */
  before?: string;
};

const tool = async ({ inbox, folders, read, ...pagination }: Input) => {
  const response = await getResend().inboxes.threads.list({
    ...inboxSelector(inbox),
    ...(folders?.length ? { folders } : {}),
    ...(read !== undefined ? { read } : {}),
    ...compactPagination(pagination),
  });
  return unwrapResponse(response, "list inbox threads");
};

export default withResend(tool);
