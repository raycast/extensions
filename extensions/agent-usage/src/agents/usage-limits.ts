import type { AmpUsage } from "../amp/types.ts";
import type { AntigravityUsage } from "../antigravity/types.ts";
import type { ClaudeRateWindow, ClaudeUsage } from "../claude/types.ts";
import type { ClinePassUsage } from "../clinepass/types.ts";
import type { CodexRateLimitWindow, CodexUsage } from "../codex/types.ts";
import type { CopilotUsage } from "../copilot/types.ts";
import type { CursorUsage } from "../cursor/types.ts";
import type { DroidUsage } from "../droid/types.ts";
import type { GeminiUsage } from "../gemini/types.ts";
import type { GrokUsage } from "../grok/types.ts";
import type { KimiUsage } from "../kimi/types.ts";
import * as minimaxParser from "../minimax/parser.ts";
import type { MiniMaxModelRemain, MiniMaxUsage } from "../minimax/types.ts";
import * as minimaxcnParser from "../minimaxcn/parser.ts";
import type { MinimaxCNUsage } from "../minimaxcn/types.ts";
import type { MistralUsage } from "../mistral/types.ts";
import type { OpencodegoUsage } from "../opencode-go/types.ts";
import type { RaycastUsage } from "../raycast/types.ts";
import type { SyntheticQuotaBucket, SyntheticUsage } from "../synthetic/types.ts";
import type { ZaiLimitEntry, ZaiUsage } from "../zai/types.ts";
import { getRemainingPercentOrNull, parseDate } from "./format.ts";

/** How much a limit matters when gauges are scarce: a provider's binding window first, per-model detail last. */
export type LimitPriority = 0 | 1 | 2;

export interface UsageLimit {
  /** Unique within a provider account. */
  key: string;
  /** Short window name shown beside the gauge. */
  label: string;
  /** Full name for the tooltip, when the label alone is ambiguous. */
  name?: string;
  percentageRemaining: number;
  priority: LimitPriority;
  /** Epoch millis of the reset. */
  resetsAt: number | null;
}

/** Usage types of the providers that report limits. Balance-only providers are left out. */
export interface LimitUsageById {
  amp: AmpUsage;
  antigravity: AntigravityUsage;
  claude: ClaudeUsage;
  clinepass: ClinePassUsage;
  codex: CodexUsage;
  copilot: CopilotUsage;
  cursor: CursorUsage;
  droid: DroidUsage;
  gemini: GeminiUsage;
  grok: GrokUsage;
  kimi: KimiUsage;
  minimax: MiniMaxUsage;
  minimaxcn: MinimaxCNUsage;
  mistral: MistralUsage;
  "opencode-go": OpencodegoUsage;
  raycast: RaycastUsage;
  synthetic: SyntheticUsage;
  zai: ZaiUsage;
}

export type LimitAgentId = keyof LimitUsageById;

type Extractor<TUsage> = (usage: TUsage, fetchedAt: number) => (UsageLimit | null)[];

function limit(
  label: string,
  percentageRemaining: number | null | undefined,
  priority: LimitPriority,
  resetsAt: number | null = null,
  identity: { key?: string; name?: string } = {},
): UsageLimit | null {
  if (typeof percentageRemaining !== "number" || !Number.isFinite(percentageRemaining)) return null;
  return {
    key: identity.key ?? label,
    label,
    ...(identity.name ? { name: identity.name } : {}),
    percentageRemaining: Math.min(100, Math.max(0, percentageRemaining)),
    priority,
    resetsAt,
  };
}

/** Converts a duration such as "2h 30m" or "now", measured at fetch time, to epoch millis. */
export function resetAfter(text: string | null | undefined, fetchedAt: number): number | null {
  if (!text) return null;
  if (text === "now") return fetchedAt;
  const units: Record<string, number> = { d: 86_400, h: 3_600, m: 60, s: 1 };
  const parts = [...text.matchAll(/(\d+)\s*([dhms])/g)];
  if (parts.length === 0) return null;
  const seconds = parts.reduce((total, [, amount, unit]) => total + Number(amount) * units[unit], 0);
  return fetchedAt + seconds * 1000;
}

function timestamp(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "" || value === 0) return null;
  return parseDate(String(value))?.getTime() ?? null;
}

/** "5-hour", "Weekly", or "30-day" for a window length in seconds. */
export function windowLabel(seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const hours = Math.round(seconds / 3600);
  if (hours < 24) return `${Math.max(1, hours)}-hour`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Daily";
  if (days === 7) return "Weekly";
  return `${days}-day`;
}

function claudeWindow(
  label: string,
  window: ClaudeRateWindow | null | undefined,
  priority: LimitPriority,
  fetchedAt: number,
) {
  return limit(label, window?.percentageRemaining, priority, resetAfter(window?.resetsIn, fetchedAt));
}

function codexWindow(
  label: string,
  window: CodexRateLimitWindow | undefined,
  priority: LimitPriority,
  fetchedAt: number,
): UsageLimit | null {
  if (!window) return null;
  const resetsAt = Number.isFinite(window.resetsInSeconds) ? fetchedAt + window.resetsInSeconds * 1000 : null;
  return limit(label, window.percentageRemaining, priority, resetsAt);
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function minimaxLimits(
  remains: MiniMaxModelRemain[],
  parser: Pick<typeof minimaxParser, "getCodingModelRemain" | "getIntervalPercent" | "getWeeklyPercent">,
): (UsageLimit | null)[] {
  const model = parser.getCodingModelRemain(remains);
  if (!model) return [];
  return [
    limit("5-hour", parser.getIntervalPercent(model), 0, timestamp(model.end_time)),
    limit("Weekly", parser.getWeeklyPercent(model), 1, timestamp(model.weekly_end_time)),
  ];
}

function syntheticBucket(label: string, bucket: SyntheticQuotaBucket, priority: LimitPriority) {
  return limit(
    label,
    getRemainingPercentOrNull(bucket.limit - bucket.requests, bucket.limit),
    priority,
    timestamp(bucket.renewsAt),
  );
}

function zaiEntry(label: string, entry: ZaiLimitEntry | null, priority: LimitPriority) {
  if (!entry) return null;
  // the API's percentage is the share used
  const remaining =
    entry.percentage != null
      ? 100 - entry.percentage
      : entry.remaining != null && entry.usage != null
        ? getRemainingPercentOrNull(entry.remaining, entry.remaining + entry.usage)
        : null;
  return limit(label, remaining, priority, timestamp(entry.resetTime));
}

const extractors: { [K in LimitAgentId]: Extractor<LimitUsageById[K]> } = {
  amp: (usage) => [
    limit("Free", usage.ampFree?.percentRemaining, 0),
    limit("Other", usage.subscription?.otherPercentRemaining, 0),
    limit("Orb", usage.subscription?.orbPercentRemaining, 1),
  ],
  antigravity: (usage, fetchedAt) => {
    const groups = usage.quotaGroups ?? [];
    if (groups.length > 0) {
      return groups.flatMap((group) =>
        group.buckets.map((bucket) =>
          limit(
            bucket.displayName,
            bucket.percentLeft,
            1,
            timestamp(bucket.resetAt) ?? resetAfter(bucket.resetsIn, fetchedAt),
            { key: `${group.displayName}:${bucket.bucketId}`, name: `${group.displayName} ${bucket.displayName}` },
          ),
        ),
      );
    }
    return [usage.primaryModel, usage.secondaryModel, usage.tertiaryModel].map((model, index) =>
      model
        ? limit(
            model.label,
            model.percentLeft,
            index === 0 ? 0 : index === 1 ? 1 : 2,
            timestamp(model.resetAt) ?? resetAfter(model.resetsIn, fetchedAt),
          )
        : null,
    );
  },
  claude: (usage, fetchedAt) => [
    claudeWindow("5-hour", usage.fiveHour, 0, fetchedAt),
    claudeWindow("Weekly", usage.sevenDay, 1, fetchedAt),
    ...Object.entries(usage.modelWindows ?? {}).map(([model, window]) =>
      claudeWindow(capitalize(model), window, 2, fetchedAt),
    ),
  ],
  clinepass: (usage) => [
    limit("5-hour", usage.fiveHourLimit.percentageRemaining, 0, timestamp(usage.fiveHourLimit.resetsAt)),
    limit("Weekly", usage.weeklyLimit.percentageRemaining, 1, timestamp(usage.weeklyLimit.resetsAt)),
    limit("Monthly", usage.monthlyLimit.percentageRemaining, 2, timestamp(usage.monthlyLimit.resetsAt)),
  ],
  codex: (usage, fetchedAt) => [
    codexWindow("5-hour", usage.fiveHourLimit, 0, fetchedAt),
    codexWindow("Weekly", usage.weeklyLimit, usage.fiveHourLimit ? 1 : 0, fetchedAt),
    codexWindow("Review", usage.codeReviewLimit, 2, fetchedAt),
    ...(usage.additionalRateLimits ?? []).flatMap((additional) =>
      additional.windows.map((window) => {
        const length = windowLabel(window.limitWindowSeconds);
        return codexWindow(length ? `${additional.name} ${length}` : additional.name, window, 2, fetchedAt);
      }),
    ),
  ],
  copilot: (usage) => [
    limit("Credits", usage.aiCreditsRemainingPercent ?? usage.premiumRemaining, 0, timestamp(usage.quotaResetDate)),
    limit("Chat", usage.chatRemaining, 2, timestamp(usage.quotaResetDate)),
  ],
  cursor: (usage) => [
    limit("Plan", usage.total.percentageRemaining, 0, timestamp(usage.total.resetsAt)),
    limit("Auto", usage.auto?.percentageRemaining, 2, timestamp(usage.auto?.resetsAt)),
    limit("API", usage.api?.percentageRemaining, 2, timestamp(usage.api?.resetsAt)),
  ],
  droid: (usage) => [
    limit("Standard", (1 - usage.standard.usedRatio) * 100, 0, timestamp(usage.endDate)),
    usage.premium.totalAllowance > 0
      ? limit("Premium", (1 - usage.premium.usedRatio) * 100, 2, timestamp(usage.endDate))
      : null,
  ],
  gemini: (usage, fetchedAt) => [
    limit("Pro", usage.proModel?.percentLeft, 0, resetAfter(usage.proModel?.resetsIn, fetchedAt)),
    limit(
      "Flash",
      usage.flashModel?.percentLeft,
      usage.proModel ? 2 : 0,
      resetAfter(usage.flashModel?.resetsIn, fetchedAt),
    ),
  ],
  grok: (usage) => [limit(usage.windowLabel, usage.percentageRemaining, 0, timestamp(usage.resetsAt))],
  kimi: (usage) => [
    usage.rateLimit
      ? limit(
          windowLabel(usage.rateLimit.windowMinutes * 60) ?? "Rate Limit",
          getRemainingPercentOrNull(usage.rateLimit.remaining, usage.rateLimit.limit),
          0,
          timestamp(usage.rateLimit.resetTime),
        )
      : null,
    limit(
      "Quota",
      getRemainingPercentOrNull(usage.remaining, usage.limit),
      usage.rateLimit ? 1 : 0,
      timestamp(usage.resetTime),
    ),
  ],
  minimax: (usage) => minimaxLimits(usage.modelRemains, minimaxParser),
  minimaxcn: (usage) => minimaxLimits(usage.modelRemains, minimaxcnParser),
  mistral: (usage) =>
    // Raycast and CLI usage drains the API allowance, not Vibe & Studio
    [...usage]
      .sort((a, b) => Number(b.name === "API") - Number(a.name === "API"))
      .map((allowance, index) =>
        limit(
          allowance.name === "API" ? "API" : "Vibe",
          allowance.percentageRemaining,
          index === 0 ? 0 : 2,
          timestamp(allowance.resetAt),
        ),
      ),
  // the API's percent is the share used
  "opencode-go": (usage) => [
    limit("Rolling", 100 - usage.rolling.percent, 0, timestamp(usage.rolling.resetsAt)),
    limit("Weekly", 100 - usage.weekly.percent, 1, timestamp(usage.weekly.resetsAt)),
    limit("Monthly", 100 - usage.monthly.percent, 2, timestamp(usage.monthly.resetsAt)),
  ],
  raycast: (usage) => [limit("Credits", usage.percentageRemaining, 0, timestamp(usage.nextCreditsAt))],
  synthetic: (usage) => [
    syntheticBucket("Requests", usage.subscription, 0),
    syntheticBucket("Search", usage.search.hourly, 2),
    syntheticBucket("Tools", usage.freeToolCalls, 2),
  ],
  zai: (usage) => [
    zaiEntry("Tokens", usage.tokenLimit, 0),
    zaiEntry("Tokens 7d", usage.weeklyTokenLimit, 1),
    zaiEntry("Tools", usage.timeLimit, 2),
    zaiEntry("Tools 7d", usage.weeklyTimeLimit, 2),
  ],
};

export function isLimitAgentId(agentId: string): agentId is LimitAgentId {
  return agentId in extractors;
}

/** The limits a provider's usage reports, in the provider's own order. */
export function getUsageLimits<K extends LimitAgentId>(
  agentId: K,
  usage: LimitUsageById[K],
  fetchedAt: number,
): UsageLimit[] {
  const extract: Extractor<LimitUsageById[K]> = extractors[agentId];
  return promoteBindingLimit(extract(usage, fetchedAt).filter((entry): entry is UsageLimit => entry !== null));
}

/** Makes the lowest of an account's main limits its only first-priority limit, since that one blocks use first. Separate pools are priority 2 so they never compete. */
function promoteBindingLimit(limits: UsageLimit[]): UsageLimit[] {
  const main = limits.filter((entry) => entry.priority < 2);
  if (main.length === 0) return limits;
  const binding = main.reduce((lowest, entry) =>
    entry.percentageRemaining < lowest.percentageRemaining ? entry : lowest,
  );
  return limits.map((entry) =>
    entry === binding ? { ...entry, priority: 0 } : entry.priority === 0 ? { ...entry, priority: 1 } : entry,
  );
}
