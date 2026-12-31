import { getResend, withResend } from "../lib/oauth";
import { compactPagination, unwrapResponse } from "./utils";

type Input = {
  /** Maximum number of inboxes to return. */
  limit?: number;
  /** Return inboxes after this cursor. */
  after?: string;
  /** Return inboxes before this cursor. */
  before?: string;
};

const tool = async (input: Input) => {
  const response = await getResend().inboxes.list(compactPagination(input));
  return unwrapResponse(response, "list inboxes");
};

export default withResend(tool);
