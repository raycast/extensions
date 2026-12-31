import type { AutomationStatus } from "resend";
import { getResend, withResend } from "../lib/oauth";
import { compactPagination, unwrapResponse } from "./utils";

type Input = {
  /** Only return enabled or disabled automations. */
  status?: AutomationStatus;
  /** Maximum number of automations to return. */
  limit?: number;
  /** Return automations after this cursor. */
  after?: string;
  /** Return automations before this cursor. */
  before?: string;
};

const tool = async ({ status, ...pagination }: Input) => {
  const response = await getResend().automations.list({
    ...(status ? { status } : {}),
    ...compactPagination(pagination),
  });
  return unwrapResponse(response, "list automations");
};

export default withResend(tool);
