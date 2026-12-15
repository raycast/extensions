import { sumBy } from "es-toolkit";
import { getLocalUsage, inRange, sumModelBreakdowns } from "../utils/local-report";
import { validateDateFormat } from "../utils/date-validator";
import { getCurrentLocalMonth } from "../utils/date-formatter";

type Input = {
  /** Start date in YYYYMMDD format */
  since?: string;
  /** End date in YYYYMMDD format */
  until?: string;
  /** Sort order */
  order?: "desc" | "asc";
  /** Show per-model cost breakdown */
  breakdown?: boolean;
  /** Use offline mode */
  offline?: boolean;
};

/**
 * Get current month's Claude Code usage statistics and model breakdowns
 * @param input - Optional input parameters for filtering and formatting
 * @returns Monthly usage data with model-wise breakdown
 * @throws Error when Claude Code's logs cannot be read
 */
export default async function getMonthlyUsage(input?: Input): Promise<{
  month: string;
  totalCost: number;
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  modelBreakdowns: Array<{
    modelName: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    totalCost: number;
  }>;
}> {
  if (input?.since) validateDateFormat(input.since, "Since");
  if (input?.until) validateDateFormat(input.until, "Until");
  // Days, not months, so a range that starts or ends mid-month counts only its own days.
  const days = inRange((await getLocalUsage()).daily, (day) => day.date, input?.since, input?.until);

  const currentMonth = getCurrentLocalMonth();
  const month = days.some((day) => day.date.startsWith(currentMonth))
    ? currentMonth
    : (days[days.length - 1]?.date.slice(0, 7) ?? currentMonth);
  const inMonth = days.filter((day) => day.date.startsWith(month));

  return {
    month,
    totalCost: sumBy(inMonth, (day) => day.totalCost),
    totalTokens: sumBy(inMonth, (day) => day.totalTokens),
    inputTokens: sumBy(inMonth, (day) => day.inputTokens),
    outputTokens: sumBy(inMonth, (day) => day.outputTokens),
    cacheCreationTokens: sumBy(inMonth, (day) => day.cacheCreationTokens),
    cacheReadTokens: sumBy(inMonth, (day) => day.cacheReadTokens),
    modelBreakdowns: sumModelBreakdowns(inMonth),
  };
}
