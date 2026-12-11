import { getLocalUsage, inRange } from "../utils/local-report";
import { validateDateFormat } from "../utils/date-validator";
import { getCurrentLocalDate } from "../utils/date-formatter";

type Input = {
  /** Start date in YYYYMMDD format */
  since?: string;
  /** End date in YYYYMMDD format */
  until?: string;
  /** Sort order */
  order?: "desc" | "asc";
  /** Show per-model cost breakdown */
  breakdown?: boolean;
};

/**
 * Get today's Claude Code usage including cost, tokens, and statistics
 * @param input - Optional input parameters for filtering and formatting
 * @returns Daily usage data with cost and token information
 * @throws Error when Claude Code's logs cannot be read
 */
export default async function getDailyUsage(input?: Input): Promise<{
  cost: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  date: string;
}> {
  if (input?.since) validateDateFormat(input.since, "Since");
  if (input?.until) validateDateFormat(input.until, "Until");
  const daily = inRange((await getLocalUsage()).daily, (day) => day.date, input?.since, input?.until);

  const today = getCurrentLocalDate();
  const todayEntry = daily.find((entry) => entry.date === today);

  if (!todayEntry) {
    const latest = daily[daily.length - 1];
    return {
      cost: latest?.totalCost || 0,
      inputTokens: latest?.inputTokens || 0,
      outputTokens: latest?.outputTokens || 0,
      totalTokens: latest?.totalTokens || 0,
      date: latest?.date || today,
    };
  }

  return {
    cost: todayEntry.totalCost,
    inputTokens: todayEntry.inputTokens,
    outputTokens: todayEntry.outputTokens,
    totalTokens: todayEntry.totalTokens,
    date: todayEntry.date,
  };
}
