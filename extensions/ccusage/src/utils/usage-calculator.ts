import { SessionData, ModelUsage } from "../types/usage-types";
import { orderBy, sumBy, groupBy, minBy, meanBy } from "es-toolkit";

export const getTopModels = (models: ModelUsage[], limit: number = 5): ModelUsage[] => {
  return orderBy(models, ["totalTokens"], ["desc"]).slice(0, limit);
};

export const getRecentSessions = (sessions: SessionData[], limit: number = 10): SessionData[] => {
  return orderBy(
    sessions,
    [(session) => (session.lastActivity ? new Date(session.lastActivity).getTime() : 0)],
    ["desc"],
  ).slice(0, limit);
};

export const calculateAverageSessionCost = (sessions: SessionData[]): number => {
  if (sessions.length === 0) return 0;
  return meanBy(sessions, (session) => session.totalCost);
};

export const calculateAverageSessionTokens = (sessions: SessionData[]): number => {
  if (sessions.length === 0) return 0;
  return meanBy(sessions, (session) => session.totalTokens);
};

// A session can use several models. Each one gets its own cost and tokens, not the session's.
const splitSessionByModel = (session: SessionData): Omit<ModelUsage, "sessionCount">[] => {
  if (session.modelBreakdowns.length === 0) {
    return [
      {
        model: session.modelsUsed[0] || "unknown",
        inputTokens: session.inputTokens,
        outputTokens: session.outputTokens,
        totalTokens: session.totalTokens,
        totalCost: session.totalCost,
      },
    ];
  }

  return session.modelBreakdowns.map((breakdown) => ({
    model: breakdown.modelName || "unknown",
    inputTokens: breakdown.inputTokens,
    outputTokens: breakdown.outputTokens,
    totalTokens:
      breakdown.inputTokens + breakdown.outputTokens + breakdown.cacheCreationTokens + breakdown.cacheReadTokens,
    totalCost: breakdown.cost,
  }));
};

/** Usage of each model. `sessionCount` is the number of sessions that used it, so the counts can overlap. */
export const calculateModelUsage = (sessions: SessionData[]): ModelUsage[] => {
  const usagesByModel = groupBy(sessions.flatMap(splitSessionByModel), (usage) => usage.model);

  const modelUsages = Object.entries(usagesByModel).map(([model, usages]) => ({
    model,
    inputTokens: sumBy(usages, (usage) => usage.inputTokens),
    outputTokens: sumBy(usages, (usage) => usage.outputTokens),
    totalTokens: sumBy(usages, (usage) => usage.totalTokens),
    totalCost: sumBy(usages, (usage) => usage.totalCost),
    sessionCount: usages.length,
  }));

  return orderBy(modelUsages, ["totalTokens"], ["desc"]);
};

export const calculateEfficiencyMetrics = (
  sessions: SessionData[],
): {
  averageInputOutputRatio: number;
  averageCostPerOutput: number;
  mostEfficientModel: string | null;
} => {
  if (sessions.length === 0) {
    return {
      averageInputOutputRatio: 0,
      averageCostPerOutput: 0,
      mostEfficientModel: null,
    };
  }

  const totalInputTokens = sumBy(sessions, (s) => s.inputTokens);
  const totalOutputTokens = sumBy(sessions, (s) => s.outputTokens);
  const totalCost = sumBy(sessions, (s) => s.totalCost);

  const averageInputOutputRatio = totalInputTokens > 0 ? totalOutputTokens / totalInputTokens : 0;
  const averageCostPerOutput = totalOutputTokens > 0 ? totalCost / totalOutputTokens : 0;

  const modelEfficiencies = calculateModelUsage(sessions)
    .map(({ model, totalCost, outputTokens }) => ({
      model,
      efficiency: outputTokens > 0 ? totalCost / outputTokens : Infinity,
    }))
    .filter(({ efficiency }) => efficiency !== Infinity);

  const mostEfficientModel =
    modelEfficiencies.length > 0 ? minBy(modelEfficiencies, ({ efficiency }) => efficiency)?.model || null : null;

  return {
    averageInputOutputRatio,
    averageCostPerOutput,
    mostEfficientModel,
  };
};

export const calculateCostBreakdown = (models: ModelUsage[]) => {
  const totalModelCost = models.reduce((sum, model) => sum + model.totalCost, 0);

  return {
    totalCost: totalModelCost,
    breakdown: models.map((model) => ({
      model: model.model,
      totalCost: model.totalCost,
      percentage: totalModelCost > 0 ? `${((model.totalCost / totalModelCost) * 100).toFixed(1)}%` : "0%",
    })),
  };
};

export const calculateTokenBreakdown = (models: ModelUsage[]) => {
  const totalModelTokens = models.reduce((sum, model) => sum + model.totalTokens, 0);

  return {
    totalTokens: totalModelTokens,
    breakdown: models.map((model) => ({
      model: model.model,
      tokens: model.totalTokens,
      percentage: totalModelTokens > 0 ? `${((model.totalTokens / totalModelTokens) * 100).toFixed(1)}%` : "0%",
    })),
  };
};

export const calculateDailyCostPercentage = (dailyCost: number, totalCost: number): string => {
  return totalCost > 0 ? `${((dailyCost / totalCost) * 100).toFixed(1)}%` : "0%";
};

export const calculateMonthlyProjection = (
  monthlyCost: number,
): { dailyAverage: number; projectedMonthlyCost: number } => {
  const now = new Date();
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dailyAverage = monthlyCost / Math.max(dayOfMonth, 1);
  const projectedMonthlyCost = dailyAverage * daysInMonth;

  return {
    dailyAverage,
    projectedMonthlyCost,
  };
};

export const calculateModelAggregates = (models: ModelUsage[]) => {
  return {
    totalTokens: models.reduce((sum, model) => sum + model.totalTokens, 0),
    totalCost: models.reduce((sum, model) => sum + model.totalCost, 0),
  };
};

export const findMostEfficientModel = (models: ModelUsage[]): ModelUsage | null => {
  if (models.length === 0) return null;

  return models.reduce((best, current) => {
    const currentEfficiency = current.totalTokens > 0 ? current.totalCost / current.totalTokens : Infinity;
    const bestEfficiency = best && best.totalTokens > 0 ? best.totalCost / best.totalTokens : Infinity;
    return currentEfficiency < bestEfficiency ? current : best;
  }, models[0] || null);
};

export const calculateModelPercentage = (modelTokens: number, totalTokens: number): string => {
  return totalTokens > 0 ? `${((modelTokens / totalTokens) * 100).toFixed(1)}%` : "0%";
};
