/**
 * Turns Antigravity replies into usage: the language server's GetUserStatus and GetCommandModelConfigs,
 * and the quota summary that the local server, Google's Cloud Code API and the CLI all report as groups.
 */
import { formatResetTime, parseDate } from "../agents/format.ts";
import type { AntigravityError, AntigravityIdentity, AntigravityModelQuota, AntigravityUsage } from "./types.ts";
import type { AntigravityQuotaBucket as Bucket, AntigravityQuotaGroup as Group } from "./types.ts";

type Fields = Record<string, unknown>;
type Outcome = { usage: AntigravityUsage | null; error: AntigravityError | null };

// ---- Reading loosely typed JSON ----

function fieldsOf(value: unknown): Fields | null {
  const isObject = typeof value === "object" && value !== null && !Array.isArray(value);
  return isObject ? (value as Fields) : null;
}

function itemsOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** A string with something in it, trimmed; null otherwise. */
function textOf(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/** A finite number, also from a numeric string (protobuf JSON sends some numbers as strings). */
function numberOf(value: unknown): number | null {
  const candidate = typeof value === "string" ? Number(value) : value;
  return typeof candidate === "number" && Number.isFinite(candidate) ? candidate : null;
}

function failed(type: AntigravityError["type"], message: string): Outcome {
  return { usage: null, error: { type, message } };
}

/** The reply's `code`, as an error message, or null when it means success (or is absent). */
function replyCodeProblem(code: unknown): string | null {
  if (code === undefined || code === null || code === 0) return null;
  if (typeof code === "number") return String(code);
  if (typeof code !== "string") return "Unknown code";
  return ["ok", "success", "0"].includes(code.toLowerCase()) ? null : "Antigravity rejected the request.";
}

/** The reply as an object whose code means success, or why it isn't one. */
function successfulReply(raw: unknown): { body: Fields } | { failure: Outcome } {
  const body = fieldsOf(raw);
  if (!body) return { failure: failed("parse_error", "Invalid API response format") };
  const problem = replyCodeProblem(body.code);
  return problem === null ? { body } : { failure: failed("api_error", problem) };
}

// ---- Quota numbers ----

type Reading = Pick<Bucket, "percentLeft" | "resetsIn" | "resetAt">;

/**
 * How much is left and when it resets. Protobuf JSON leaves zeros out, so a quota with a reset time
 * but no fraction is used up; one with neither says nothing and is skipped (null).
 */
function readingOf(fraction: unknown, resetTime: unknown): Reading | null {
  const left = numberOf(fraction);
  const reset = textOf(resetTime);
  if (left === null && reset === null) return null;
  const percent = Math.round((left ?? 0) * 100);
  return {
    percentLeft: Math.min(100, Math.max(0, percent)),
    resetsIn: formatResetTime(reset),
    resetAt: reset ? (parseDate(reset)?.toISOString() ?? null) : null,
  };
}

// ---- Per-model quotas (GetUserStatus / GetCommandModelConfigs) ----

function modelQuotaOf(raw: unknown): AntigravityModelQuota | null {
  const config = fieldsOf(raw);
  const quota = fieldsOf(config?.quotaInfo);
  if (!config || !quota) return null;
  const reading = readingOf(quota.remainingFraction, quota.resetTime);
  if (!reading) return null;
  const label = textOf(config.label);
  return {
    label: label ?? "Unknown model",
    modelId: textOf(fieldsOf(config.modelOrAlias)?.model) ?? label ?? "unknown",
    ...reading,
  };
}

function modelQuotasOf(configs: unknown): AntigravityModelQuota[] {
  return itemsOf(configs).flatMap((config) => modelQuotaOf(config) ?? []);
}

type ModelTest = (label: string) => boolean;

/** Matches labels that mention every word given (case-insensitive). */
function mentions(...words: string[]): ModelTest {
  return (label) => words.every((word) => label.toLowerCase().includes(word));
}

/**
 * The display slots in order: Gemini Pro (High first), Gemini Flash, then Claude (Opus, Sonnet without
 * thinking, any Claude). Within a slot, earlier tests win.
 */
const DISPLAY_SLOTS: ModelTest[][] = [
  [mentions("gemini", "pro", "high"), mentions("gemini", "pro")],
  [mentions("gemini", "flash")],
  [
    mentions("claude", "opus"),
    (label) => mentions("claude", "sonnet")(label) && !mentions("thinking")(label),
    mentions("claude"),
  ],
];
const DISPLAYED_MODELS = 3;

/** Up to three models to headline: one per slot, then the emptiest of the rest. No model appears twice. */
export function selectDisplayModels(candidates: AntigravityModelQuota[]): AntigravityModelQuota[] {
  const picked = new Map<string, AntigravityModelQuota>();
  const pick = (model: AntigravityModelQuota | undefined): void => {
    if (model && !picked.has(model.modelId) && picked.size < DISPLAYED_MODELS) picked.set(model.modelId, model);
  };

  for (const tests of DISPLAY_SLOTS) {
    const match = tests.map((test) => candidates.find((model) => test(model.label))).find(Boolean);
    pick(match);
  }
  const rest = candidates.filter((model) => !picked.has(model.modelId));
  for (const model of rest.sort((a, b) => a.percentLeft - b.percentLeft)) pick(model);

  return [...picked.values()];
}

function usageFromModels(models: AntigravityModelQuota[]): Omit<AntigravityUsage, "accountEmail" | "accountPlan"> {
  const [primary, secondary, tertiary] = selectDisplayModels(models);
  return {
    models,
    primaryModel: primary ?? null,
    secondaryModel: secondary ?? null,
    tertiaryModel: tertiary ?? null,
  };
}

const PLAN_NAME_KEYS = ["planDisplayName", "displayName", "productName", "planName", "planShortName"];

function planNameOf(userStatus: Fields): string | null {
  const planInfo = fieldsOf(fieldsOf(userStatus.planStatus)?.planInfo);
  const names = PLAN_NAME_KEYS.map((key) => textOf(planInfo?.[key]));
  return names.find((name) => name !== null) ?? null;
}

/**
 * GetUserStatus: account, plan and per-model quotas, plus the quota groups from RetrieveUserQuotaSummary
 * when the server answered that too.
 */
export function parseAntigravityUserStatusResponse(raw: unknown, quotaSummaryRaw?: unknown): Outcome {
  const reply = successfulReply(raw);
  if ("failure" in reply) return reply.failure;
  const userStatus = fieldsOf(reply.body.userStatus);
  if (!userStatus) return failed("parse_error", "Missing userStatus");

  const models = modelQuotasOf(fieldsOf(userStatus.cascadeModelConfigData)?.clientModelConfigs);
  const groups = quotaSummaryRaw ? quotaGroupsOf(quotaSummaryRaw) : [];
  if (models.length === 0 && groups.length === 0) return failed("parse_error", "No quota models available");

  return {
    usage: {
      accountEmail: textOf(userStatus.email),
      accountPlan: planNameOf(userStatus),
      ...usageFromModels(models),
      quotaGroups: groups.length > 0 ? groups : undefined,
    },
    error: null,
  };
}

/** Whether a GetUserStatus reply passes the checks parseAntigravityUserStatusResponse makes before reading quotas. */
export function isUsableUserStatusResponse(response: unknown): boolean {
  const reply = successfulReply(response);
  return "body" in reply && fieldsOf(reply.body.userStatus) !== null;
}

/** GetCommandModelConfigs: per-model quotas only, no account. */
export function parseAntigravityCommandModelConfigsResponse(raw: unknown): Outcome {
  const reply = successfulReply(raw);
  if ("failure" in reply) return reply.failure;
  const models = modelQuotasOf(reply.body.clientModelConfigs);
  if (models.length === 0) return failed("parse_error", "No quota models available");
  return { usage: { accountEmail: null, accountPlan: null, ...usageFromModels(models) }, error: null };
}

// ---- Quota groups (RetrieveUserQuotaSummary, Cloud Code, `agy usage`) ----

function bucketOf(raw: unknown): Bucket | null {
  const fields = fieldsOf(raw);
  const reading = fields && readingOf(fields.remainingFraction, fields.resetTime);
  if (!fields || !reading) return null;
  const description = textOf(fields.description);
  return {
    bucketId: textOf(fields.bucketId) ?? "unknown",
    displayName: textOf(fields.displayName) ?? "Limit",
    ...(description ? { description } : {}),
    window: textOf(fields.window) ?? "unknown",
    ...reading,
  };
}

function groupOf(raw: unknown): Group | null {
  const fields = fieldsOf(raw);
  const buckets = itemsOf(fields?.buckets).flatMap((bucket) => bucketOf(bucket) ?? []);
  if (!fields || buckets.length === 0) return null;
  const description = textOf(fields.description);
  return {
    displayName: textOf(fields.displayName) ?? "Unknown group",
    ...(description ? { description } : {}),
    buckets,
  };
}

/** Groups with at least one usable bucket, from `{ groups }`, `{ response: { groups } }` or `{ summary: { groups } }`. */
function quotaGroupsOf(raw: unknown): Group[] {
  const body = fieldsOf(raw);
  const holder = fieldsOf(body?.response) ?? fieldsOf(body?.summary) ?? body;
  return itemsOf(holder?.groups).flatMap((group) => groupOf(group) ?? []);
}

/** A quota summary as usage, with the account the caller already knows (if any). */
export function parseAntigravityQuotaSummaryResponse(raw: unknown, account?: Partial<AntigravityIdentity>): Outcome {
  const groups = quotaGroupsOf(raw);
  if (groups.length === 0) return failed("parse_error", "No quota groups available");
  return {
    usage: {
      accountEmail: textOf(account?.email),
      accountPlan: textOf(account?.plan),
      ...usageFromModels([]),
      quotaGroups: groups,
    },
    error: null,
  };
}

// ---- Identity replies from Google ----

/** The plan from loadCodeAssist: the paid subscription's name, else the current tier's. */
export function extractAntigravityPlanFromLoadCodeAssist(reply: unknown): string | null {
  const body = fieldsOf(reply);
  return textOf(fieldsOf(body?.paidTier)?.name) ?? textOf(fieldsOf(body?.currentTier)?.name);
}

/** The email from Google's OpenID userinfo reply. */
export function extractEmailFromUserInfo(reply: unknown): string | null {
  return textOf(fieldsOf(reply)?.email);
}
