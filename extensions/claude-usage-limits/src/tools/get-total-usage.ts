import { getLocalUsage } from "../utils/local-report";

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

  const modelBreakdowns = new Map<
    string,
    {
      modelName: string;
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
      totalCost: number;
    }
  >();

  data.daily.forEach((day) => {
    day.modelBreakdowns.forEach((breakdown) => {
      const existing = modelBreakdowns.get(breakdown.modelName);
      if (existing) {
        existing.inputTokens += breakdown.inputTokens;
        existing.outputTokens += breakdown.outputTokens;
        existing.totalTokens = existing.inputTokens + existing.outputTokens;
        existing.totalCost += breakdown.cost;
      } else {
        modelBreakdowns.set(breakdown.modelName, {
          modelName: breakdown.modelName,
          inputTokens: breakdown.inputTokens,
          outputTokens: breakdown.outputTokens,
          totalTokens: breakdown.inputTokens + breakdown.outputTokens,
          totalCost: breakdown.cost,
        });
      }
    });
  });

  return {
    totalCost: data.totals.totalCost,
    totalTokens: data.totals.totalTokens,
    inputTokens: data.totals.inputTokens,
    outputTokens: data.totals.outputTokens,
    cacheCreationTokens: data.totals.cacheCreationTokens,
    cacheReadTokens: data.totals.cacheReadTokens,
    modelBreakdowns: Array.from(modelBreakdowns.values()),
  };
}
