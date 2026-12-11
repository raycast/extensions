import { getPreferenceValues, updateCommandMetadata } from "@raycast/api";
import { formatCost, formatTokensAsMTok, getTokenEfficiency } from "./utils/data-formatter";
import { getCurrentLocalDate, getCurrentLocalMonth } from "./utils/date-formatter";
import { fetchClaudeUsageLimits } from "./utils/claude-api-client";
import { getLocalUsage } from "./utils/local-report";

const DAILY_PLACEHOLDERS = [
  "{dailyCost}",
  "{dailyTokens}",
  "{dailyInputTokens}",
  "{dailyOutputTokens}",
  "{dailyRatio}",
] as const;
const MONTHLY_PLACEHOLDERS = ["{monthlyCost}", "{monthlyTokens}", "{monthlyRatio}"] as const;
const LIMIT_PLACEHOLDERS = ["{usageLimit}"] as const;

const pick = (row?: { totalCost: number; totalTokens: number; inputTokens: number; outputTokens: number }) =>
  row
    ? { cost: row.totalCost, tokens: row.totalTokens, inputTokens: row.inputTokens, outputTokens: row.outputTokens }
    : null;

const fetchDailyData = async () => {
  try {
    const today = getCurrentLocalDate();
    return pick((await getLocalUsage()).daily.find((e) => e.date === today));
  } catch {
    return null;
  }
};

const fetchMonthlyData = async () => {
  try {
    const month = getCurrentLocalMonth();
    return pick((await getLocalUsage()).monthly.find((e) => e.month === month));
  } catch {
    return null;
  }
};

const fetchUsageLimit = async () => {
  const result = await fetchClaudeUsageLimits();
  if (result.status !== "ok") return null;

  const window = result.data.five_hour ?? result.data.seven_day;
  return window ? Math.round(window.utilization * 10) / 10 : null;
};

export default async function Command() {
  const { subtitleTemplate } = getPreferenceValues<Preferences.ClaudeCodeStats>();
  const template = subtitleTemplate || "Today: {dailyCost}";

  const needsDaily = DAILY_PLACEHOLDERS.some((p) => template.includes(p));
  const needsMonthly = MONTHLY_PLACEHOLDERS.some((p) => template.includes(p));
  const needsLimit = LIMIT_PLACEHOLDERS.some((p) => template.includes(p));

  const [daily, monthly, usageLimit] = await Promise.all([
    needsDaily ? fetchDailyData() : null,
    needsMonthly ? fetchMonthlyData() : null,
    needsLimit ? fetchUsageLimit() : null,
  ]);

  const subtitle = template
    .replace("{dailyCost}", formatCost(daily?.cost))
    .replace("{dailyTokens}", formatTokensAsMTok(daily?.tokens))
    .replace("{dailyInputTokens}", formatTokensAsMTok(daily?.inputTokens))
    .replace("{dailyOutputTokens}", formatTokensAsMTok(daily?.outputTokens))
    .replace("{dailyRatio}", getTokenEfficiency(daily?.inputTokens ?? 0, daily?.outputTokens ?? 0))
    .replace("{monthlyCost}", formatCost(monthly?.cost))
    .replace("{monthlyTokens}", formatTokensAsMTok(monthly?.tokens))
    .replace("{monthlyRatio}", getTokenEfficiency(monthly?.inputTokens ?? 0, monthly?.outputTokens ?? 0))
    .replace("{usageLimit}", usageLimit != null ? `${usageLimit}%` : "N/A");

  await updateCommandMetadata({ subtitle });
}
