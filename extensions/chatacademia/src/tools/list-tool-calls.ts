import { listToolCalls } from "../lib/api";

type Input = {
  /** Start of the period, ISO 8601. Omit for 30 days ago. */
  from?: string;
  /** End of the period, ISO 8601. Omit for now. */
  to?: string;
  /** Only calls of this ChatAcademia tool, snake_case (e.g. "search_papers"). */
  tool?: string;
  /** Only calls with this status. */
  status?: "pending" | "succeeded" | "failed" | "cancelled";
  /** Page number, starting at 1. */
  page?: number;
  /** Calls per page, 1–100. */
  pageSize?: number;
};

/**
 * List the user's recent ChatAcademia tool calls, newest first, with tool, time, status, duration and credits charged. Free. Use it when the user wants to inspect individual past requests or charges.
 */
export default async function tool(input: Input) {
  return listToolCalls(input);
}
