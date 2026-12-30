import { getUsageSummary } from "../lib/api";

type Input = {
  /** Start of the period, ISO 8601 date or date-time (e.g. 2026-11-01). Omit for 30 days ago. */
  from?: string;
  /** End of the period, ISO 8601. Omit for now. */
  to?: string;
};

/**
 * Summarize the user's ChatAcademia tool calls made through Raycast and other connected apps over a period (default 30 days, at most 366): counts by status, credits charged and a per-tool breakdown. Free.
 */
export default async function tool(input: Input) {
  return getUsageSummary(input.from, input.to);
}
