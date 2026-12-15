import type { SuppressionOrigin } from "resend";
import { getResend, withResend } from "../lib/oauth";
import { compactPagination, unwrapResponse } from "./utils";

type Input = {
  /** Only return suppressions created by a bounce, a spam complaint, or manually. */
  origin?: SuppressionOrigin;
  /** Maximum number of suppressions to return. */
  limit?: number;
  /** Return suppressions after this cursor. */
  after?: string;
  /** Return suppressions before this cursor. */
  before?: string;
};

const tool = async ({ origin, ...pagination }: Input) => {
  const response = await getResend().suppressions.list({
    ...(origin ? { origin } : {}),
    ...compactPagination(pagination),
  });
  return unwrapResponse(response, "list suppressions");
};

export default withResend(tool);
