/**
 * Per-provider quota metrics for the Agent Usage widget. Keys match
 * `WIDGET_METRICS` in `widget-metrics.ts`. Values are REMAINING percentages
 * (0–100) with an optional reset countdown. Pure: type-only provider imports
 * plus pure parsers/formatters, so it runs under `node --test`.
 */
import type { AmpUsage } from "../amp/types.ts";
import type { ClaudeUsage } from "../claude/types.ts";
import type { ClinePassUsage } from "../clinepass/types.ts";
import type { CodexUsage } from "../codex/types.ts";
import type { CopilotUsage } from "../copilot/types.ts";
import type { CursorUsage } from "../cursor/types.ts";
import type { DroidUsage } from "../droid/types.ts";
import type { GeminiUsage } from "../gemini/types.ts";
import type { GrokUsage } from "../grok/types.ts";
import type { KimiUsage } from "../kimi/types.ts";
import { getCodingModelRemain, getIntervalPercent, getWeeklyPercent } from "../minimax/parser.ts";
import type { MiniMaxUsage } from "../minimax/types.ts";
import {
  getCodingModelRemain as getCodingModelRemainCN,
  getIntervalPercent as getIntervalPercentCN,
  getWeeklyPercent as getWeeklyPercentCN,
} from "../minimaxcn/parser.ts";
import type { MinimaxCNUsage } from "../minimaxcn/types.ts";
import type { MistralUsage } from "../mistral/types.ts";
import type { OpencodegoUsage } from "../opencode-go/types.ts";
import type { SyntheticQuotaBucket, SyntheticUsage } from "../synthetic/types.ts";
import type { VercelTokenPassUsage } from "../vercel-token-pass/types.ts";
import type { ZaiLimitEntry, ZaiUsage } from "../zai/types.ts";
import { parseDate } from "./format.ts";

export interface WidgetWindow {
  /** Metric key from `WIDGET_METRICS`. */
  key: string;
  /** Short label shown on the gauge, e.g. "5h" or "API". */
  label: string;
  remaining: number;
  /**
   * Absolute reset time (ms since epoch), when the provider reports one. Kept
   * absolute so the countdown is computed when the gauge is drawn, not when the
   * (possibly cached) usage was fetched.
   */
  resetsAt?: number;
}

/** Extractors get the payload's fetch time to anchor provider-relative countdowns. */
export type WidgetWindowsOf<TUsage> = (usage: TUsage, fetchedAt: number) => WidgetWindow[];

type Candidate = {
  key: string;
  label: string;
  remaining: number | null | undefined;
  resetsAt?: number;
};

function windows(...candidates: Candidate[]): WidgetWindow[] {
  return candidates
    .filter(
      (c): c is Candidate & { remaining: number } => typeof c.remaining === "number" && Number.isFinite(c.remaining),
    )
    .map(({ key, label, remaining, resetsAt }) => ({
      key,
      label,
      remaining: Math.min(100, Math.max(0, remaining)),
      ...(resetsAt !== undefined ? { resetsAt } : {}),
    }));
}

/** ISO / epoch reset timestamp → ms since epoch, or undefined when unknown. */
function resetFromDate(value: string | number | null | undefined): number | undefined {
  if (value === null || value === undefined || value === "" || value === 0) return undefined;
  return parseDate(String(value))?.getTime();
}

/** A countdown reported relative to the fetch → absolute time. */
function resetAfter(fetchedAt: number, seconds: number | null | undefined): number | undefined {
  if (seconds == null || !Number.isFinite(seconds)) return undefined;
  return fetchedAt + Math.max(0, seconds) * 1000;
}

function percentOf(remaining: number, limit: number): number | undefined {
  return limit > 0 ? (remaining / limit) * 100 : undefined;
}

export function getClaudeWindows(usage: ClaudeUsage): WidgetWindow[] {
  return windows(
    {
      key: "5h",
      label: "5h",
      remaining: usage.fiveHour?.percentageRemaining,
      resetsAt: resetFromDate(usage.fiveHour?.resetsAt),
    },
    {
      key: "week",
      label: "Week",
      remaining: usage.sevenDay?.percentageRemaining,
      resetsAt: resetFromDate(usage.sevenDay?.resetsAt),
    },
    // Model-scoped weekly limits (`seven_day_sonnet`, `weekly_scoped` for Fable…). The text
    // summary, detail panel and accessory all report them, so Tightest Limit must count them:
    // otherwise a 0%-left model window hides behind shared limits that still have quota.
    ...Object.entries(usage.modelWindows ?? {}).map(([model, window]) => ({
      key: `model:${model}`,
      label: `Weekly ${model.charAt(0).toUpperCase()}${model.slice(1)}`,
      remaining: window.percentageRemaining,
      resetsAt: resetFromDate(window.resetsAt),
    })),
  );
}

/** Same windows as the list accessory's `effectiveRemainingPercent`, so Tightest Limit matches it. */
export function getCodexWindows(usage: CodexUsage, fetchedAt: number): WidgetWindow[] {
  const { fiveHourLimit: five, weeklyLimit: week, codeReviewLimit: review } = usage;
  return windows(
    {
      key: "5h",
      label: "5h",
      remaining: five?.percentageRemaining,
      resetsAt: resetAfter(fetchedAt, five?.resetsInSeconds),
    },
    {
      key: "week",
      label: "Week",
      remaining: week?.percentageRemaining,
      resetsAt: resetAfter(fetchedAt, week?.resetsInSeconds),
    },
    {
      key: "review",
      label: "Review",
      remaining: review?.percentageRemaining,
      resetsAt: resetAfter(fetchedAt, review?.resetsInSeconds),
    },
  );
}

export function getClinePassWindows(usage: ClinePassUsage): WidgetWindow[] {
  return windows(
    {
      key: "5h",
      label: "5h",
      remaining: usage.fiveHourLimit?.percentageRemaining,
      resetsAt: resetFromDate(usage.fiveHourLimit?.resetsAt),
    },
    {
      key: "week",
      label: "Week",
      remaining: usage.weeklyLimit?.percentageRemaining,
      resetsAt: resetFromDate(usage.weeklyLimit?.resetsAt),
    },
    {
      key: "month",
      label: "Month",
      remaining: usage.monthlyLimit?.percentageRemaining,
      resetsAt: resetFromDate(usage.monthlyLimit?.resetsAt),
    },
  );
}

/** OpenCode Go reports percentage USED per window. */
export function getOpencodegoWindows(usage: OpencodegoUsage): WidgetWindow[] {
  const remaining = (used: number | undefined) => (used === undefined ? undefined : 100 - used);
  return windows(
    {
      key: "5h",
      label: "5h",
      remaining: remaining(usage.rolling?.percent),
      resetsAt: resetFromDate(usage.rolling?.resetsAt),
    },
    {
      key: "week",
      label: "Week",
      remaining: remaining(usage.weekly?.percent),
      resetsAt: resetFromDate(usage.weekly?.resetsAt),
    },
    {
      key: "month",
      label: "Month",
      remaining: remaining(usage.monthly?.percent),
      resetsAt: resetFromDate(usage.monthly?.resetsAt),
    },
  );
}

export function getMiniMaxWindows(usage: MiniMaxUsage, fetchedAt: number): WidgetWindow[] {
  const model = getCodingModelRemain(usage.modelRemains);
  if (!model) return [];
  return windows(
    {
      key: "5h",
      label: "5h",
      remaining: getIntervalPercent(model),
      resetsAt: resetAfter(fetchedAt, model.remains_time / 1000),
    },
    {
      key: "week",
      label: "Week",
      remaining: getWeeklyPercent(model),
      resetsAt: resetAfter(fetchedAt, model.weekly_remains_time / 1000),
    },
  );
}

export function getMinimaxCNWindows(usage: MinimaxCNUsage, fetchedAt: number): WidgetWindow[] {
  const model = getCodingModelRemainCN(usage.modelRemains);
  if (!model) return [];
  // Same rule as the MinimaxCN accessory and detail panel: when the API drops the
  // percentage of an exhausted quota but its reset timer is still running, it's 0%.
  const orExhausted = (percent: number | null, remainsMs: number) => percent ?? (remainsMs > 0 ? 0 : null);
  return windows(
    {
      key: "5h",
      label: "5h",
      remaining: orExhausted(getIntervalPercentCN(model), model.remains_time),
      resetsAt: resetAfter(fetchedAt, model.remains_time / 1000),
    },
    {
      key: "week",
      label: "Week",
      remaining: orExhausted(getWeeklyPercentCN(model), model.weekly_remains_time),
      resetsAt: resetAfter(fetchedAt, model.weekly_remains_time / 1000),
    },
  );
}

const ZAI_UNIT_MINUTES: Record<string, number> = { days: 1440, hours: 60, minutes: 1 };

/** Window length from the parser's "<number> <unit>" description, or null when the unit is unknown. */
function zaiWindowMinutes(entry: ZaiLimitEntry): number | null {
  const match = /^(\d+)\s+(days|hours|minutes)$/.exec(entry.windowDescription.trim());
  return match ? Number(match[1]) * ZAI_UNIT_MINUTES[match[2]] : null;
}

/**
 * z.ai's percentage is USED, not remaining. When the API omits it, derive it from
 * the counts like the main command's `getRemainingNumericPercent` does.
 */
function zaiRemaining(entry: ZaiLimitEntry): number | undefined {
  if (entry.percentage != null) return 100 - entry.percentage;
  if (entry.remaining != null && entry.usage != null) {
    const total = entry.remaining + entry.usage;
    if (total > 0) return percentOf(entry.remaining, total);
    // No usage on a zero quota means the quota is untouched.
    if (entry.remaining === 0 && entry.usage === 0) return 100;
  }
  return undefined;
}

/**
 * z.ai reports percentage USED; only the token windows are time-based quotas.
 * The parser fills `tokenLimit` first, so a weekly-only plan lands there; classify
 * each window by its reported duration instead of by which field it's in.
 */
export function getZaiWindows(usage: ZaiUsage): WidgetWindow[] {
  const candidates = [
    { entry: usage.tokenLimit, fallbackKey: "short" },
    { entry: usage.weeklyTokenLimit, fallbackKey: "week" },
  ].flatMap(({ entry, fallbackKey }): Candidate[] => {
    const remaining = entry ? zaiRemaining(entry) : undefined;
    if (!entry || remaining === undefined) return [];
    const minutes = zaiWindowMinutes(entry);
    const key =
      minutes === null ? fallbackKey : minutes >= 28 * 1440 ? "month" : minutes >= 7 * 1440 ? "week" : "short";
    const label =
      key === "week" ? "Week" : key === "month" ? "Month" : minutes === null ? "Short" : formatMinutes(minutes);
    return [{ key, label, remaining, resetsAt: resetFromDate(entry.resetTime) }];
  });
  // Two entries can classify into one metric (e.g. a 5h and a 1d window both "short");
  // keep the one with the least remaining quota so Tightest Limit stays tightest.
  const tightest = new Map<string, Candidate>();
  for (const candidate of candidates) {
    const current = tightest.get(candidate.key);
    if (!current || (candidate.remaining ?? Infinity) < (current.remaining ?? Infinity)) {
      tightest.set(candidate.key, candidate);
    }
  }
  return windows(...tightest.values());
}

export function getKimiWindows(usage: KimiUsage): WidgetWindow[] {
  const rate = usage.rateLimit;
  return windows(
    ...(rate
      ? [
          {
            key: "rate",
            label: formatMinutes(rate.windowMinutes),
            remaining: percentOf(rate.remaining, rate.limit),
            resetsAt: resetFromDate(rate.resetTime),
          },
        ]
      : []),
    {
      key: "quota",
      label: "Quota",
      remaining: percentOf(usage.remaining, usage.limit),
      resetsAt: resetFromDate(usage.resetTime),
    },
  );
}

export function getGrokWindows(usage: GrokUsage): WidgetWindow[] {
  const label = usage.windowLabel === "Weekly" ? "Week" : usage.windowLabel === "Monthly" ? "Month" : usage.windowLabel;
  return windows({
    key: "credits",
    label,
    remaining: usage.percentageRemaining,
    resetsAt: resetFromDate(usage.resetsAt),
  });
}

export function getMistralWindows(usage: MistralUsage): WidgetWindow[] {
  const find = (name: "API" | "Vibe & Studio") => usage.find((allowance) => allowance.name === name);
  const api = find("API");
  const studio = find("Vibe & Studio");
  return windows(
    { key: "api", label: "API", remaining: api?.percentageRemaining, resetsAt: resetFromDate(api?.resetAt) },
    {
      key: "studio",
      label: "Studio",
      remaining: studio?.percentageRemaining,
      resetsAt: resetFromDate(studio?.resetAt),
    },
  );
}

export function getGeminiWindows(usage: GeminiUsage): WidgetWindow[] {
  return windows(
    {
      key: "pro",
      label: "Pro",
      remaining: usage.proModel?.percentLeft,
      resetsAt: resetFromDate(usage.proModel?.resetAt),
    },
    {
      key: "flash",
      label: "Flash",
      remaining: usage.flashModel?.percentLeft,
      resetsAt: resetFromDate(usage.flashModel?.resetAt),
    },
  );
}

export function getCursorWindows(usage: CursorUsage): WidgetWindow[] {
  return windows(
    {
      key: "total",
      label: "Total",
      remaining: usage.total?.percentageRemaining,
      resetsAt: resetFromDate(usage.total?.resetsAt),
    },
    {
      key: "auto",
      label: "Auto",
      remaining: usage.auto?.percentageRemaining,
      resetsAt: resetFromDate(usage.auto?.resetsAt),
    },
    {
      key: "api",
      label: "API",
      remaining: usage.api?.percentageRemaining,
      resetsAt: resetFromDate(usage.api?.resetsAt),
    },
  );
}

export function getAmpWindows(usage: AmpUsage): WidgetWindow[] {
  return windows(
    { key: "free", label: "Free", remaining: usage.ampFree?.percentRemaining },
    { key: "other", label: "Other", remaining: usage.subscription?.otherPercentRemaining },
    { key: "orb", label: "Orb", remaining: usage.subscription?.orbPercentRemaining },
  );
}

export function getCopilotWindows(usage: CopilotUsage): WidgetWindow[] {
  const resetsAt = resetFromDate(usage.quotaResetDate);
  return windows(
    {
      key: "credits",
      label: "Credits",
      remaining: usage.aiCreditsRemainingPercent ?? usage.premiumRemaining,
      resetsAt,
    },
    { key: "chat", label: "Chat", remaining: usage.chatRemaining, resetsAt },
  );
}

export function getDroidWindows(usage: DroidUsage): WidgetWindow[] {
  const resetsAt = resetFromDate(usage.endDate);
  return windows(
    { key: "standard", label: "Standard", remaining: (1 - usage.standard.usedRatio) * 100, resetsAt },
    ...(usage.premium.totalAllowance > 0
      ? [{ key: "premium", label: "Premium", remaining: (1 - usage.premium.usedRatio) * 100, resetsAt }]
      : []),
  );
}

export function getSyntheticWindows(usage: SyntheticUsage): WidgetWindow[] {
  const bucket = (key: string, label: string, b: SyntheticQuotaBucket | undefined): Candidate => ({
    key,
    label,
    remaining: b ? percentOf(b.limit - b.requests, b.limit) : undefined,
    resetsAt: resetFromDate(b?.renewsAt),
  });
  return windows(
    bucket("subscription", "Sub", usage.subscription),
    bucket("search", "Search", usage.search?.hourly),
    bucket("tools", "Tools", usage.freeToolCalls),
  );
}

export function getVercelTokenPassWindows(usage: VercelTokenPassUsage): WidgetWindow[] {
  return windows(
    {
      key: "5h",
      label: "5h",
      remaining: usage.window?.percentageRemaining,
      resetsAt: resetFromDate(usage.window?.resetsAt),
    },
    {
      key: "month",
      label: "Month",
      remaining: usage.percentageRemaining,
      resetsAt: resetFromDate(usage.resetsAt),
    },
  );
}

function formatMinutes(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) return `${minutes / 1440}d`;
  if (minutes >= 60 && minutes % 60 === 0) return `${minutes / 60}h`;
  return `${minutes}m`;
}
