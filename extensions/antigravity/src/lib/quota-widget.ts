import { formatDelta, QuotaGroup, QuotaModel } from "./quota";

export type ModelPoolId = "google" | "claude-gpt" | "other";
export type QuotaDisplayMode = "used" | "remaining";
export type UsageSeverity = "critical" | "warning" | "normal" | "unknown";

export interface WeeklyQuotaSummary {
  id: ModelPoolId;
  title: string;
  fraction?: number;
  value: string;
  subtitle?: string;
  tooltip: string;
  severity: UsageSeverity;
  remainingPercentage: number | null;
  usedPercentage: number | null;
  resetTime: Date | null;
  models: QuotaModel[];
}

interface SerializedQuotaModel {
  label: string;
  modelId: string;
  remainingFraction: number | null;
  remainingPercentage: number | null;
  isExhausted: boolean;
  resetTime: string | null;
  timeUntilReset: number | null;
}

interface SerializedQuotaGroup {
  key: string;
  models: SerializedQuotaModel[];
  remainingPercentage: number | null;
  resetTime: string | null;
  isExhausted: boolean;
}

interface CachedQuotaSnapshot {
  fetchedAt: number;
  groups: SerializedQuotaGroup[];
}

const POOL_TITLES: Record<ModelPoolId, string> = {
  google: "Google models",
  "claude-gpt": "Claude & GPT models",
  other: "Other models",
};

const MAX_CACHE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const GOOGLE_MODEL_PATTERN = /\b(gemini|google|gemma|imagen|veo)\b/i;
const CLAUDE_GPT_MODEL_PATTERN = /\b(claude|anthropic|gpt|openai|o1|o3|o4)\b/i;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function getValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function getNormalizedRemainingFraction(
  model: Pick<QuotaModel, "remainingFraction" | "remainingPercentage" | "isExhausted">,
): number | null {
  if (typeof model.remainingFraction === "number" && Number.isFinite(model.remainingFraction)) {
    return clamp01(model.remainingFraction);
  }
  if (typeof model.remainingPercentage === "number" && Number.isFinite(model.remainingPercentage)) {
    return clamp01(model.remainingPercentage / 100);
  }
  if (model.isExhausted) {
    return 0;
  }
  return null;
}

export function classifyModelCategory(model: Pick<QuotaModel, "label" | "modelId">): ModelPoolId {
  const normalized = `${model.label} ${model.modelId}`.replace(/[_-]+/g, " ");
  if (GOOGLE_MODEL_PATTERN.test(normalized)) {
    return "google";
  }
  if (CLAUDE_GPT_MODEL_PATTERN.test(normalized)) {
    return "claude-gpt";
  }
  return "other";
}

function pickRepresentativeModel(models: QuotaModel[]): {
  remainingFraction: number | null;
  resetTime: Date | null;
} {
  const withFraction = models
    .map((model) => ({
      model,
      remainingFraction: getNormalizedRemainingFraction(model),
      resetTime: getValidDate(model.resetTime),
    }))
    .filter((entry): entry is { model: QuotaModel; remainingFraction: number; resetTime: Date | null } => {
      return entry.remainingFraction !== null;
    });

  if (withFraction.length === 0) {
    const fallbackReset = models.map((m) => getValidDate(m.resetTime)).find((d): d is Date => d !== null) ?? null;
    return { remainingFraction: null, resetTime: fallbackReset };
  }

  // Pick the most constrained quota first (lowest remainingFraction).
  // On ties, prefer the longest reset window (so weekly pools win over short windows when both are 100%).
  withFraction.sort((a, b) => {
    if (a.remainingFraction !== b.remainingFraction) {
      return a.remainingFraction - b.remainingFraction;
    }
    const aTime = a.resetTime?.getTime() ?? -Infinity;
    const bTime = b.resetTime?.getTime() ?? -Infinity;
    return bTime - aTime;
  });

  return {
    remainingFraction: withFraction[0].remainingFraction,
    resetTime: withFraction[0].resetTime,
  };
}

export function formatResetSubtitle(
  resetTime: Date | null,
  remainingFraction: number | null,
  nowMs = Date.now(),
): string | undefined {
  const validReset = getValidDate(resetTime);
  if (validReset) {
    const deltaMs = validReset.getTime() - nowMs;
    if (deltaMs > 0) {
      const resetText = `Resets in ${formatDelta(deltaMs)}`;
      return remainingFraction === 0 ? `Exhausted · ${resetText}` : resetText;
    }
    return "Reset pending";
  }

  if (remainingFraction === 0) {
    return "Exhausted";
  }

  return undefined;
}

function getSeverity(remainingFraction: number | null): UsageSeverity {
  if (remainingFraction === null) return "unknown";
  if (remainingFraction <= 0.1) return "critical";
  if (remainingFraction <= 0.3) return "warning";
  return "normal";
}

function buildTooltip(
  title: string,
  models: QuotaModel[],
  displayMode: QuotaDisplayMode,
  usedPercentage: number | null,
  remainingPercentage: number | null,
  options?: { isStale?: boolean; fetchedAt?: number; nowMs?: number },
): string {
  const nowMs = options?.nowMs ?? Date.now();
  const lines: string[] = [];

  if (options?.isStale && typeof options.fetchedAt === "number") {
    const ageMs = Math.max(1000, nowMs - options.fetchedAt);
    lines.push(`Cached ${formatDelta(ageMs)} ago (Antigravity not running)`);
  }

  if (usedPercentage !== null && remainingPercentage !== null) {
    lines.push(`${title}: ${usedPercentage}% used (${remainingPercentage}% left)`);
  } else {
    lines.push(`${title}: Usage unavailable`);
  }

  const sortedModels = [...models].sort((a, b) => {
    const fa = getNormalizedRemainingFraction(a) ?? Infinity;
    const fb = getNormalizedRemainingFraction(b) ?? Infinity;
    return fa - fb;
  });

  const maxLines = 6;
  for (const model of sortedModels.slice(0, maxLines)) {
    const rf = getNormalizedRemainingFraction(model);
    if (rf === null) {
      lines.push(`${model.label}: N/A`);
    } else {
      const pct = displayMode === "used" ? Math.round((1 - rf) * 100) : Math.round(rf * 100);
      lines.push(`${model.label}: ${pct}% ${displayMode === "used" ? "used" : "left"}`);
    }
  }

  if (sortedModels.length > maxLines) {
    lines.push(`+${sortedModels.length - maxLines} more`);
  }

  return lines.join("\n");
}

export function buildWeeklyUsageSummaries(
  groups: QuotaGroup[],
  options?: {
    displayMode?: QuotaDisplayMode;
    nowMs?: number;
    isStale?: boolean;
    fetchedAt?: number;
  },
): WeeklyQuotaSummary[] {
  const displayMode: QuotaDisplayMode = options?.displayMode === "remaining" ? "remaining" : "used";
  const nowMs = options?.nowMs ?? Date.now();

  const buckets = new Map<ModelPoolId, QuotaModel[]>([
    ["google", []],
    ["claude-gpt", []],
    ["other", []],
  ]);

  const seenModels = new Set<string>();
  for (const group of groups) {
    for (const model of group.models) {
      const dedupeKey = `${model.modelId}|${model.label}`;
      if (seenModels.has(dedupeKey)) continue;
      seenModels.add(dedupeKey);

      const category = classifyModelCategory(model);
      buckets.get(category)!.push(model);
    }
  }

  const order: ModelPoolId[] = ["google", "claude-gpt", "other"];
  const summaries: WeeklyQuotaSummary[] = [];

  for (const id of order) {
    const models = buckets.get(id)!;
    if (models.length === 0) continue;

    const title = POOL_TITLES[id];
    const { remainingFraction, resetTime } = pickRepresentativeModel(models);

    if (remainingFraction === null) {
      summaries.push({
        id,
        title,
        fraction: undefined,
        value: "N/A",
        subtitle: formatResetSubtitle(resetTime, null, nowMs),
        tooltip: buildTooltip(title, models, displayMode, null, null, options),
        severity: "unknown",
        remainingPercentage: null,
        usedPercentage: null,
        resetTime,
        models,
      });
      continue;
    }

    const usedFraction = Number((1 - remainingFraction).toFixed(4));
    const remainingPercentage = Math.round(remainingFraction * 100);
    const usedPercentage = Math.round(usedFraction * 100);
    const fraction = displayMode === "used" ? usedFraction : remainingFraction;
    const value = displayMode === "used" ? `${usedPercentage}% used` : `${remainingPercentage}% left`;

    summaries.push({
      id,
      title,
      fraction,
      value,
      subtitle: formatResetSubtitle(resetTime, remainingFraction, nowMs),
      tooltip: buildTooltip(title, models, displayMode, usedPercentage, remainingPercentage, options),
      severity: getSeverity(remainingFraction),
      remainingPercentage,
      usedPercentage,
      resetTime,
      models,
    });
  }

  return summaries;
}

export function serializeQuotaGroups(groups: QuotaGroup[], fetchedAt = Date.now()): string {
  const payload: CachedQuotaSnapshot = {
    fetchedAt,
    groups: groups.map((group) => ({
      key: group.key,
      remainingPercentage: group.remainingPercentage,
      resetTime: getValidDate(group.resetTime)?.toISOString() ?? null,
      isExhausted: group.isExhausted,
      models: group.models.map((model) => ({
        label: model.label,
        modelId: model.modelId,
        remainingFraction: model.remainingFraction,
        remainingPercentage: model.remainingPercentage,
        isExhausted: model.isExhausted,
        resetTime: getValidDate(model.resetTime)?.toISOString() ?? null,
        timeUntilReset: model.timeUntilReset,
      })),
    })),
  };

  return JSON.stringify(payload);
}

export function deserializeCachedSnapshot(
  raw: string | undefined,
  nowMs = Date.now(),
): { groups: QuotaGroup[]; fetchedAt: number } | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as CachedQuotaSnapshot;
    if (
      !parsed ||
      typeof parsed.fetchedAt !== "number" ||
      !Array.isArray(parsed.groups) ||
      parsed.groups.length === 0
    ) {
      return null;
    }

    if (nowMs - parsed.fetchedAt > MAX_CACHE_AGE_MS) {
      return null;
    }

    const groups: QuotaGroup[] = parsed.groups
      .map((group): QuotaGroup | null => {
        const groupResetTime = getValidDate(group.resetTime);
        const activeModels = (Array.isArray(group.models) ? group.models : [])
          .map((model): QuotaModel => {
            const resetTime = getValidDate(model.resetTime);
            return {
              label: model.label,
              modelId: model.modelId,
              remainingFraction: model.remainingFraction,
              remainingPercentage: model.remainingPercentage,
              isExhausted: model.isExhausted,
              resetTime,
              timeUntilReset: resetTime ? resetTime.getTime() - nowMs : null,
              raw: undefined,
            };
          })
          .filter((model) => {
            const effectiveReset = model.resetTime ?? groupResetTime;
            return effectiveReset === null || effectiveReset.getTime() > nowMs;
          });

        if (activeModels.length === 0) {
          return null;
        }

        const validPcts = activeModels.map((x) => x.remainingPercentage).filter((p): p is number => p !== null);
        const remainingPercentage = validPcts.length
          ? Number((validPcts.reduce((a, b) => a + b, 0) / validPcts.length).toFixed(2))
          : null;
        const resetTime = activeModels.find((x) => x.resetTime)?.resetTime ?? groupResetTime;
        const isExhausted = activeModels.every((x) => x.isExhausted);

        return {
          key: group.key,
          remainingPercentage,
          resetTime,
          isExhausted,
          models: activeModels,
        };
      })
      .filter((group): group is QuotaGroup => group !== null);

    if (groups.length === 0) {
      return null;
    }

    return { groups, fetchedAt: parsed.fetchedAt };
  } catch {
    return null;
  }
}
