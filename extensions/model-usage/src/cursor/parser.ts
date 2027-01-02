import type { CursorCostUsage, CursorRateWindow, CursorRequestUsage, CursorUsage } from "./types.ts";

/** Every field in Cursor's responses may be missing or null: plans report different subsets. */
type Reported<T> = { [K in keyof T]?: T[K] | null };

/** A money bucket from `/api/usage-summary`; amounts are in cents. */
type CentsBucket = Reported<{ enabled: boolean; used: number; limit: number }>;

/** The plan bucket also splits its spend into Auto and API pools, as percentages. */
type PlanBucket = CentsBucket & Reported<{ autoPercentUsed: number; apiPercentUsed: number; totalPercentUsed: number }>;

/** `/api/usage-summary`. */
export type CursorUsageSummary = Reported<{
  billingCycleStart: string;
  billingCycleEnd: string;
  membershipType: string;
  individualUsage: Reported<{ plan: PlanBucket; onDemand: CentsBucket; overall: CentsBucket }>;
  teamUsage: Reported<{ onDemand: CentsBucket; pooled: CentsBucket }>;
}>;

/** `/api/auth/me`. */
export type CursorUserInfo = Reported<{ email: string; name: string; sub: string }>;

/** `/api/usage`: request counts by model; only the `gpt-4` entry carries the plan's allowance. */
export type CursorRequestUsageResponse = Reported<{
  "gpt-4": Reported<{ numRequests: number; numRequestsTotal: number; maxRequestUsage: number }>;
}>;

const NO_TOTAL_MESSAGE = "Cursor didn't report a usage total. Try again later.";
const KNOWN_PLANS = new Set(["enterprise", "pro", "hobby", "team"]);

/** The summary's buckets in one place; switched-off ones are already dropped (the plan never is). */
interface Buckets {
  plan: PlanBucket | null;
  overall: CentsBucket | null;
  pooled: CentsBucket | null;
  myOnDemand: CentsBucket | null;
  teamOnDemand: CentsBucket | null;
}

type Dollars = { used: number; limit: number };

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const positive = (value: unknown): number | null => {
  const n = num(value);
  return n !== null && n > 0 ? n : null;
};
const toPercent = (value: number): number => Math.min(100, Math.max(0, value));
const centsToDollars = (cents: number): number => cents / 100;

/** Cursor leaves switched-off buckets in the response (`enabled: false`); they are placeholders, not usage. */
function liveBucket(bucket: CentsBucket | null | undefined): CentsBucket | null {
  return bucket && bucket.enabled !== false ? bucket : null;
}

function bucketsOf(summary: CursorUsageSummary): Buckets {
  const mine = summary.individualUsage ?? {};
  const team = summary.teamUsage ?? {};
  return {
    plan: mine.plan ?? null,
    overall: liveBucket(mine.overall),
    pooled: liveBucket(team.pooled),
    myOnDemand: liveBucket(mine.onDemand),
    teamOnDemand: liveBucket(team.onDemand),
  };
}

/** Spent share of a bucket that has both an amount and a positive cap. */
function bucketShare(bucket: CentsBucket | null): number | null {
  const used = num(bucket?.used);
  const cap = positive(bucket?.limit);
  return used === null || cap === null ? null : toPercent((used / cap) * 100);
}

/** The plan's total as Cursor reports it: its own percentage, its cents, or the overall or team pool. */
function reportedTotal({ plan, overall, pooled }: Buckets): number | null {
  const direct = num(plan?.totalPercentUsed);
  if (direct !== null) return toPercent(direct);
  return bucketShare(plan) ?? bucketShare(overall) ?? bucketShare(pooled);
}

/**
 * Auto and API as two pools, when both are reported. Cursor zeroes both once it stops reporting them, so
 * a pair of zeros only counts on a plan that has spent nothing.
 */
function splitPools(plan: PlanBucket | null): { auto: number; api: number } | null {
  const auto = num(plan?.autoPercentUsed);
  const api = num(plan?.apiPercentUsed);
  if (auto === null || api === null || Math.min(auto, api) < 0) return null;
  const nothingSpent = (num(plan?.totalPercentUsed) ?? num(plan?.used)) === 0;
  return auto + api > 0 || nothingSpent ? { auto, api } : null;
}

/** Whether the usage summary can fill the card by itself; request counts are read only when it can't. */
export function cursorSummaryHasMeter(summary: CursorUsageSummary): boolean {
  const buckets = bucketsOf(summary);
  return reportedTotal(buckets) !== null || splitPools(buckets.plan) !== null;
}

function requestCounts(response: CursorRequestUsageResponse | null): CursorRequestUsage | null {
  const counts = response?.["gpt-4"];
  const allowance = positive(counts?.maxRequestUsage);
  const made = num(counts?.numRequestsTotal) ?? num(counts?.numRequests);
  if (allowance === null || made === null) return null;
  const used = Math.max(0, made);
  return { used, limit: allowance, usedPercent: (used / allowance) * 100 };
}

function meter(usedPercent: number, resetsAt: string | null): CursorRateWindow {
  const used = toPercent(usedPercent);
  return { usedPercent: used, percentageRemaining: Math.max(0, 100 - used), resetsAt };
}

function optionalMeter(usedPercent: unknown, resetsAt: string | null): CursorRateWindow | null {
  const value = num(usedPercent);
  return value === null ? null : meter(value, resetsAt);
}

/**
 * On-demand spend: your own capped bucket first, else the team's capped pool (with your share beside
 * it), else your uncapped spend when there is any.
 */
function onDemandSpend({ myOnDemand, teamOnDemand }: Buckets, resetsAt: string | null): CursorCostUsage | null {
  const mySpend = centsToDollars(num(myOnDemand?.used) ?? 0);
  const myCap = positive(myOnDemand?.limit);
  const teamCap = positive(teamOnDemand?.limit);
  if (myCap !== null) {
    return { usedUsd: mySpend, limitUsd: centsToDollars(myCap), personalUsedUsd: null, resetsAt };
  }
  if (teamCap !== null) {
    const teamSpend = centsToDollars(num(teamOnDemand?.used) ?? 0);
    const personal = mySpend > 0 ? mySpend : null;
    return { usedUsd: teamSpend, limitUsd: centsToDollars(teamCap), personalUsedUsd: personal, resetsAt };
  }
  return mySpend > 0 ? { usedUsd: mySpend, limitUsd: null, personalUsedUsd: null, resetsAt } : null;
}

/** Both amounts of a bucket in dollars, when it reports both. */
function bucketDollars(bucket: CentsBucket | null): Dollars | null {
  const used = num(bucket?.used);
  const cap = num(bucket?.limit);
  return used === null || cap === null ? null : { used: centsToDollars(used), limit: centsToDollars(cap) };
}

/** Included usage: the plan's own cents when it has any, else the overall or team pool, else nothing. */
function includedSpend({ plan, overall, pooled }: Buckets): Dollars {
  return (
    bucketDollars(plan) ??
    bucketDollars(overall) ??
    bucketDollars(pooled) ?? { used: centsToDollars(num(plan?.used) ?? 0), limit: 0 }
  );
}

function planDisplayName(membershipType: string | null): string {
  if (!membershipType) return "Unknown";
  const lower = membershipType.toLowerCase();
  const word = KNOWN_PLANS.has(lower) ? lower : membershipType;
  return `Cursor ${word.charAt(0).toUpperCase()}${word.slice(1)}`;
}

function presentText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/**
 * Throws when neither the summary nor the request counts report a usage total, so a changed or empty
 * response reads as an error instead of "0% used". Request counts are used only when the summary has
 * no meter of its own.
 */
export function parseCursorUsage(
  summary: CursorUsageSummary,
  user: CursorUserInfo | null,
  counts: CursorRequestUsageResponse | null,
  source: string,
): CursorUsage {
  const { billingCycleStart = null, billingCycleEnd = null, membershipType = null } = summary;
  const buckets = bucketsOf(summary);
  const reported = reportedTotal(buckets);
  const pools = splitPools(buckets.plan);
  const requests = reported === null && pools === null ? requestCounts(counts) : null;
  // With no total of its own, two pools stand in by the fuller one: never more headroom than either has.
  const total = reported ?? requests?.usedPercent ?? (pools && Math.max(pools.auto, pools.api));
  if (total === null) throw new Error(NO_TOTAL_MESSAGE);

  const included = includedSpend(buckets);
  const placeholders = !pools && buckets.plan?.autoPercentUsed === 0 && buckets.plan.apiPercentUsed === 0;
  const email = presentText(user?.email);
  return {
    account: email ?? planDisplayName(membershipType),
    source,
    total: meter(total, billingCycleEnd),
    auto: placeholders ? null : optionalMeter(buckets.plan?.autoPercentUsed, billingCycleEnd),
    api: placeholders ? null : optionalMeter(buckets.plan?.apiPercentUsed, billingCycleEnd),
    onDemand: onDemandSpend(buckets, billingCycleEnd),
    legacyRequests: requests,
    planUsedUsd: included.used,
    planLimitUsd: included.limit,
    billingCycleStart,
    billingCycleEnd,
    membershipType,
    accountEmail: email,
    accountName: presentText(user?.name),
  };
}
