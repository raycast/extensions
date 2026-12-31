import { join } from "path";
import { environment } from "@raycast/api";
import type { DailyUsageResponse } from "../types/usage-types";
import { readLocalUsage } from "./local-usage";

/** Claude Code's usage from this Mac's logs, sharing one index across every command. */
export const getLocalUsage = () => readLocalUsage(join(environment.supportPath, "claude-log-index.json"));

/** Keeps rows whose key (a date or month) falls in an optional YYYYMMDD range. */
export const inRange = <T>(rows: T[], key: (row: T) => string, since?: string, until?: string) =>
  rows.filter((row) => {
    const value = key(row).replace(/-/g, "");
    return (!since || value >= since.slice(0, value.length)) && (!until || value <= until.slice(0, value.length));
  });

/** Adds up each model's tokens and cost across days. */
export const sumModelBreakdowns = (days: DailyUsageResponse[]) => {
  const models = new Map<
    string,
    { modelName: string; inputTokens: number; outputTokens: number; totalTokens: number; totalCost: number }
  >();
  for (const { modelName, inputTokens, outputTokens, cost } of days.flatMap((day) => day.modelBreakdowns)) {
    const sum = models.get(modelName) ?? { modelName, inputTokens: 0, outputTokens: 0, totalTokens: 0, totalCost: 0 };
    sum.inputTokens += inputTokens;
    sum.outputTokens += outputTokens;
    sum.totalTokens += inputTokens + outputTokens;
    sum.totalCost += cost;
    models.set(modelName, sum);
  }
  return [...models.values()];
};
