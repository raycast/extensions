import { format, startOfWeek, subDays } from "date-fns";
import type { SummaryUsageReport } from "../types/usage-types";
import type { BrimAgent } from "./brim-agents";
import { formatResetTime } from "./usage-limits-formatter";

type WidgetReading = {
  id: string;
  kind: string;
  agent: string;
  label: string;
  percent: number | null;
  value: string | null;
  resetsAt: string | null;
  windowHours: number | null;
  stale: boolean;
};

export type WidgetLimit = WidgetReading & { percent: number };

/** Agents Brim has an icon for. */
const AGENT_ICONS = new Set([
  "claude",
  "codex",
  "cursor",
  "antigravity",
  "copilot",
  "devin",
  "grok",
  "muse",
  "ollama",
  "opencode",
  "openrouter",
  "zai",
]);

export const agentIconPath = (kind: string) => (AGENT_ICONS.has(kind) ? `agents/${kind}.svg` : "extension-icon.png");

/** Brim names an account "Claude · me@example.com". Cards are narrow, so the account shows only when two would look alike. */
const shortNames = (agents: BrimAgent[]): string[] => {
  const parts = agents.map(({ name }) => name.split(" · "));
  return parts.map(([provider, ...account]) => {
    const isShared = parts.filter(([other]) => other === provider).length > 1;
    return isShared && account.length > 0 ? `${provider} · ${account.join(" · ").split("@")[0]}` : provider;
  });
};

/** Every reading, including values without a percentage, in the saved agent order. */
export const widgetReadings = (agents: BrimAgent[]): WidgetReading[] => {
  const names = shortNames(agents);
  return agents.flatMap((agent, index) =>
    agent.limits.map((limit) => ({
      id: `${agent.id}:${limit.key}`,
      kind: agent.id === "claude-code" ? "claude" : agent.id.split("@")[0],
      agent: names[index],
      label: limit.label,
      percent: limit.utilization,
      value: limit.value,
      resetsAt: limit.resetsAt,
      windowHours: limit.windowHours,
      stale: agent.stale,
    })),
  );
};

export const widgetLimits = (agents: BrimAgent[]): WidgetLimit[] =>
  widgetReadings(agents).filter((reading): reading is WidgetLimit => reading.percent !== null);

const highest = (limits: WidgetLimit[]) => limits.reduce((top, limit) => (limit.percent > top.percent ? limit : top));

/** Each agent's most used limit, keeping the agents' order. */
export const tightestLimits = (agents: BrimAgent[]): WidgetLimit[] => {
  const limits = widgetLimits(agents);
  return agents.flatMap(({ id }) => {
    const own = limits.filter((limit) => limit.id.startsWith(`${id}:`));
    return own.length > 0 ? [highest(own)] : [];
  });
};

/** The limit that resets soonest, leaving out those with nothing used. */
export const nextReset = (limits: WidgetLimit[], now = Date.now()) =>
  limits
    .flatMap((limit) => {
      const endsAt = limit.resetsAt ? Date.parse(limit.resetsAt) : NaN;
      return limit.percent > 0 && endsAt > now ? [{ ...limit, endsAt }] : [];
    })
    .sort((a, b) => a.endsAt - b.endsAt)[0];

/** The one line that matters most across every limit. */
export const limitStatus = (limits: WidgetLimit[], now = new Date()): { title: string; subtitle: string } => {
  const top = highest(limits);
  const name = `${top.agent} ${top.label}`;
  const hasStaleReadings = limits.some((limit) => limit.stale);
  const stale = hasStaleReadings ? " · Some readings may be stale" : "";
  if (top.percent < 70) {
    return {
      title: hasStaleReadings ? "Limits May Be Stale" : "All Limits Healthy",
      subtitle: `Highest is ${name} at ${Math.round(top.percent)}%${stale}`,
    };
  }
  const others = limits.filter((limit) => limit !== top && limit.percent >= 70).length;
  const details = [
    ...(top.resetsAt ? [`Resets ${formatResetTime(top.resetsAt, now)}`] : []),
    ...(others > 0 ? [`${others} more running high`] : []),
  ];
  return {
    title: top.percent >= 100 ? `${name} Used Up` : `${name} at ${Math.round(top.percent)}%`,
    subtitle: `${details.join(" · ") || "Running high"}${stale}`,
  };
};

type Total = { cost: number; tokens: number };
const total = (row?: { totalCost: number; totalTokens: number }): Total => ({
  cost: row?.totalCost ?? 0,
  tokens: row?.totalTokens ?? 0,
});

/** Today, this week and this month. A period without a row is one with no usage. */
export const currentTotals = (report: SummaryUsageReport, now = new Date()) => {
  const week = format(startOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd");
  return {
    today: total(report.daily?.find((row) => row.date === format(now, "yyyy-MM-dd"))),
    week: total(report.weekly?.find((row) => row.week === week)),
    month: total(report.monthly?.find((row) => row.month === format(now, "yyyy-MM"))),
  };
};

/** One total per day up to today, with a zero for each day without usage. */
export const dailyTotals = (report: SummaryUsageReport, days: number, now = new Date()): Total[] => {
  const rows = new Map(report.daily?.map((row) => [row.date, row]));
  return Array.from({ length: days }, (_, index) =>
    total(rows.get(format(subDays(now, days - 1 - index), "yyyy-MM-dd"))),
  );
};
