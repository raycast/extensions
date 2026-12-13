import type { AutomationRunStatus } from "resend";
import { getResend, withResend } from "../lib/oauth";
import { compactPagination, unwrapResponse } from "./utils";

type Input = {
  /** The automation ID. Get it from list-automations. */
  automationId: string;
  /** Only return runs with these statuses. */
  status?: AutomationRunStatus[];
  /** Maximum number of runs to return. */
  limit?: number;
  /** Return runs after this cursor. */
  after?: string;
  /** Return runs before this cursor. */
  before?: string;
};

const tool = async ({ automationId, status, ...pagination }: Input) => {
  const response = await getResend().automations.runs.list({
    automationId,
    ...(status?.length ? { status } : {}),
    ...compactPagination(pagination),
  });
  return unwrapResponse(response, "list automation runs");
};

export default withResend(tool);
