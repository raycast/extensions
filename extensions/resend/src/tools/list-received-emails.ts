import { getResend, withResend } from "../lib/oauth";
import { compactPagination, unwrapResponse } from "./utils";

type Input = {
  /** Only return emails received by one of these addresses (exact match, up to 20). */
  to?: string[];
  /** Inclusive lower bound on when the email arrived, as an ISO 8601 date or datetime. Read as UTC without an offset. */
  startDate?: string;
  /** Upper bound on when the email arrived, as an ISO 8601 date or datetime. A bare date covers that whole day. */
  endDate?: string;
  /** Maximum number of emails to return. */
  limit?: number;
  /** Return emails after this cursor. */
  after?: string;
  /** Return emails before this cursor. */
  before?: string;
};

const tool = async ({ to, startDate, endDate, ...pagination }: Input) => {
  const response = await getResend().emails.receiving.list({
    ...(to?.length ? { to } : {}),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...compactPagination(pagination),
  });
  return unwrapResponse(response, "list received emails");
};

export default withResend(tool);
