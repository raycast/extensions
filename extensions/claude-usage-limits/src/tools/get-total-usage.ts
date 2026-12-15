import { getLocalUsage, sumModelBreakdowns } from "../utils/local-report";

/**
 * Get comprehensive Claude Code usage statistics including totals and model breakdowns
 * @returns Complete usage statistics with model-wise breakdown
 * @throws Error when Claude Code's logs cannot be read
 */
export default async function getTotalUsage(): Promise<{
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
  const data = await getLocalUsage();

  return {
    totalCost: data.totals.totalCost,
    totalTokens: data.totals.totalTokens,
    inputTokens: data.totals.inputTokens,
    outputTokens: data.totals.outputTokens,
    cacheCreationTokens: data.totals.cacheCreationTokens,
    cacheReadTokens: data.totals.cacheReadTokens,
    modelBreakdowns: sumModelBreakdowns(data.daily),
  };
}
