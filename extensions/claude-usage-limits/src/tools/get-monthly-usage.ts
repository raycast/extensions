import { getLocalUsage, inRange } from "../utils/local-report";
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
  const monthly = inRange((await getLocalUsage()).monthly, (month) => month.month, input?.since, input?.until);

  const currentMonth = getCurrentLocalMonth();
  const monthlyEntry = monthly.find((entry) => entry.month === currentMonth);

  if (!monthlyEntry) {
    const latest = monthly[monthly.length - 1];
    return {
      month: latest?.month || currentMonth,
      totalCost: latest?.totalCost || 0,
      totalTokens: latest?.totalTokens || 0,
      inputTokens: latest?.inputTokens || 0,
      outputTokens: latest?.outputTokens || 0,
      cacheCreationTokens: latest?.cacheCreationTokens || 0,
      cacheReadTokens: latest?.cacheReadTokens || 0,
      modelBreakdowns:
        latest?.modelBreakdowns?.map((breakdown) => ({
          modelName: breakdown.modelName,
          inputTokens: breakdown.inputTokens,
          outputTokens: breakdown.outputTokens,
          totalTokens: breakdown.inputTokens + breakdown.outputTokens,
          totalCost: breakdown.cost,
        })) || [],
    };
  }

  return {
    month: monthlyEntry.month,
    totalCost: monthlyEntry.totalCost,
    totalTokens: monthlyEntry.totalTokens,
    inputTokens: monthlyEntry.inputTokens,
    outputTokens: monthlyEntry.outputTokens,
    cacheCreationTokens: monthlyEntry.cacheCreationTokens,
    cacheReadTokens: monthlyEntry.cacheReadTokens,
    modelBreakdowns:
      monthlyEntry.modelBreakdowns?.map((breakdown) => ({
        modelName: breakdown.modelName,
        inputTokens: breakdown.inputTokens,
        outputTokens: breakdown.outputTokens,
        totalTokens: breakdown.inputTokens + breakdown.outputTokens,
        totalCost: breakdown.cost,
      })) || [],
  };
}
