import type { InboxMessageFolder } from "resend";
import { getResend, withResend } from "../lib/oauth";
import { compactPagination, inboxSelector, unwrapResponse } from "./utils";

type Input = {
  /** The inbox ID or email address. Get it from list-inboxes. */
  inbox: string;
  /** Free-text search across subject and body. */
  query?: string;
  /** Only match emails from these addresses. */
  from?: string[];
  /** Only match emails sent to these addresses. */
  to?: string[];
  /** Only match threads with (true) or without (false) attachments. */
  hasAttachment?: boolean;
  /** Inclusive lower bound, as an ISO 8601 date or datetime. */
  startDate?: string;
  /** Upper bound, as an ISO 8601 date or datetime. A bare date covers that whole day. */
  endDate?: string;
  /** Only search these folders. Defaults to every folder. */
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

const tool = async ({ inbox, limit, after, before, ...filters }: Input) => {
  const search = {
    ...filters,
    query: filters.query?.trim() || undefined,
    from: nonEmpty(filters.from),
    to: nonEmpty(filters.to),
    folders: nonEmpty(filters.folders),
  };
  if (Object.values(search).every((value) => value === undefined)) {
    throw new Error("Provide at least one search filter, or use list-inbox-threads to browse");
  }

  const response = await getResend().inboxes.threads.search({
    ...inboxSelector(inbox),
    ...search,
    ...compactPagination({ limit, after, before }),
  });
  return unwrapResponse(response, "search inbox threads");
};

function nonEmpty<T>(values: T[] | undefined) {
  return values?.length ? values : undefined;
}

export default withResend(tool);
