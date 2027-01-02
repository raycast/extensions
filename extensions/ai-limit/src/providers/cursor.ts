import { PROVIDER_META, type ExtensionPrefs, type ProviderUsage, type QuotaWindow, type UsageSource } from "../types";
import { findCursorToken } from "../utils/credentials";
import { decodeJwtPayload, makePercentWindow, safeIsoFromUnknown } from "../utils/format";
import type { FetchResult } from "./claude";

interface CursorUsageSummaryResponse {
  billingCycleEnd?: string | number;
  membershipType?: string;
  isUnlimited?: boolean;
  individualUsage?: {
    plan?: {
      enabled?: boolean;
      used?: number;
      limit?: number;
      remaining?: number;
      totalPercentUsed?: number;
      autoPercentUsed?: number;
      apiPercentUsed?: number;
    };
    onDemand?: {
      enabled?: boolean;
      used?: number;
      limit?: number | null;
      remaining?: number | null;
    };
  };
}

interface CursorRpcUsageResponse {
  billingCycleEnd?: string | number;
  planUsage?: {
    totalSpend?: number;
    includedSpend?: number;
    limit?: number;
    remaining?: number;
    totalPercentUsed?: number;
    autoPercentUsed?: number;
    apiPercentUsed?: number;
  };
  spendLimitUsage?: {
    overallSpend?: number;
    overallLimit?: number;
    overallRemaining?: number;
  };
}

function parseUsageSummary(data: CursorUsageSummaryResponse, source: UsageSource): ProviderUsage {
  const meta = PROVIDER_META.cursor;
  const plan = data.individualUsage?.plan;
  const resetsAt = safeIsoFromUnknown(data.billingCycleEnd);
  const windows: QuotaWindow[] = [];

  if (plan) {
    const usedPercent =
      typeof plan.totalPercentUsed === "number"
        ? plan.totalPercentUsed
        : typeof plan.used === "number" && typeof plan.limit === "number" && plan.limit > 0
          ? (plan.used / plan.limit) * 100
          : undefined;

    if (usedPercent !== undefined) {
      windows.push(
        makePercentWindow({
          id: "monthly",
          label: "Monthly",
          fullLabel: "Monthly Included Plan Usage",
          usedPercent,
          used: typeof plan.used === "number" ? plan.used / 100 : undefined,
          limit: typeof plan.limit === "number" ? plan.limit / 100 : undefined,
          remaining: typeof plan.remaining === "number" ? plan.remaining / 100 : undefined,
          unit: typeof plan.limit === "number" ? "usd" : undefined,
          resetsAt,
          primary: true,
        }),
      );
    }

    if (typeof plan.autoPercentUsed === "number" && plan.autoPercentUsed > 0) {
      windows.push(
        makePercentWindow({
          id: "auto",
          label: "Auto",
          fullLabel: "Auto Models Pool",
          usedPercent: plan.autoPercentUsed,
          resetsAt,
        }),
      );
    }

    if (typeof plan.apiPercentUsed === "number" && plan.apiPercentUsed > 0) {
      windows.push(
        makePercentWindow({
          id: "api",
          label: "API",
          fullLabel: "Named / API Models Pool",
          usedPercent: plan.apiPercentUsed,
          resetsAt,
        }),
      );
    }
  }

  const onDemand = data.individualUsage?.onDemand;
  const metadata: ProviderUsage["metadata"] = [];
  if (onDemand?.enabled && typeof onDemand.used === "number") {
    metadata.push({
      label: "On-Demand Spend",
      value: `$${(onDemand.used / 100).toFixed(2)}${onDemand.limit ? ` / $${(onDemand.limit / 100).toFixed(2)}` : ""}`,
    });
  }

  return {
    ...meta,
    status: windows.length > 0 || data.isUnlimited ? "ok" : "error",
    source,
    plan: data.membershipType ? data.membershipType.toUpperCase() : undefined,
    windows,
    metadata: metadata.length > 0 ? metadata : undefined,
    updatedAt: Date.now(),
    message:
      windows.length === 0
        ? data.isUnlimited
          ? "Unlimited plan"
          : "No plan usage data returned by Cursor."
        : undefined,
  };
}

function parseRpcUsage(data: CursorRpcUsageResponse, source: UsageSource): ProviderUsage {
  const meta = PROVIDER_META.cursor;
  const plan = data.planUsage;
  const resetsAt = safeIsoFromUnknown(data.billingCycleEnd);
  const windows: QuotaWindow[] = [];

  if (plan) {
    const used = plan.includedSpend ?? plan.totalSpend;
    const usedPercent =
      typeof plan.totalPercentUsed === "number"
        ? plan.totalPercentUsed
        : typeof used === "number" && typeof plan.limit === "number" && plan.limit > 0
          ? (used / plan.limit) * 100
          : undefined;

    if (usedPercent !== undefined) {
      windows.push(
        makePercentWindow({
          id: "monthly",
          label: "Monthly",
          fullLabel: "Monthly Plan Usage",
          usedPercent,
          used: typeof used === "number" ? used / 100 : undefined,
          limit: typeof plan.limit === "number" ? plan.limit / 100 : undefined,
          remaining: typeof plan.remaining === "number" ? plan.remaining / 100 : undefined,
          unit: typeof plan.limit === "number" ? "usd" : undefined,
          resetsAt,
          primary: true,
        }),
      );
    }

    if (typeof plan.autoPercentUsed === "number" && plan.autoPercentUsed > 0) {
      windows.push(
        makePercentWindow({
          id: "auto",
          label: "Auto",
          fullLabel: "Auto Models Pool",
          usedPercent: plan.autoPercentUsed,
          resetsAt,
        }),
      );
    }

    if (typeof plan.apiPercentUsed === "number" && plan.apiPercentUsed > 0) {
      windows.push(
        makePercentWindow({
          id: "api",
          label: "API",
          fullLabel: "Named / API Models Pool",
          usedPercent: plan.apiPercentUsed,
          resetsAt,
        }),
      );
    }
  }

  return {
    ...meta,
    status: windows.length > 0 ? "ok" : "error",
    source,
    windows,
    updatedAt: Date.now(),
    message: windows.length === 0 ? "No plan usage returned by Cursor RPC." : undefined,
  };
}

function buildCookieFromToken(token: string): string | undefined {
  if (token.includes("%3A%3A") || token.includes("::")) {
    return token.includes("::") && !token.includes("%3A%3A") ? encodeURIComponent(token) : token;
  }
  const payload = decodeJwtPayload(token);
  const sub = typeof payload?.sub === "string" ? payload.sub : undefined;
  if (sub) {
    return `${encodeURIComponent(sub)}%3A%3A${encodeURIComponent(token)}`;
  }
  return undefined;
}

export async function fetchCursorUsage(prefs: ExtensionPrefs): Promise<FetchResult> {
  const meta = PROVIDER_META.cursor;
  const prefToken = prefs.cursorToken?.trim();
  const token = prefToken || (await findCursorToken());
  const source: UsageSource = prefToken ? "api-key" : "local-app";

  if (!token) {
    return {
      usage: {
        ...meta,
        status: "unconfigured",
        windows: [],
        message: meta.setupHint,
      },
    };
  }

  const isCookieStyle = token.includes("%3A%3A") || token.includes("::");

  try {
    // Try Connect-RPC first when we have a Bearer JWT
    if (!isCookieStyle) {
      const rpcRes = await fetch("https://api2.cursor.sh/aiserver.v1.DashboardService/GetCurrentPeriodUsage", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "Connect-Protocol-Version": "1",
          "User-Agent": "ai-limit-raycast/1.0",
        },
        body: "{}",
        signal: AbortSignal.timeout(8000),
      });

      if (rpcRes.status === 429) {
        return {
          backoffMs: 15 * 60_000,
          usage: {
            ...meta,
            status: "error",
            source,
            windows: [],
            message: "Rate limited by Cursor (HTTP 429). Backing off before retrying.",
          },
        };
      }

      if (rpcRes.ok) {
        const data = (await rpcRes.json()) as CursorRpcUsageResponse;
        const parsed = parseRpcUsage(data, source);
        if (parsed.status === "ok") {
          return { usage: parsed };
        }
      }
    }

    // Fallback (or primary when cookie token is provided): web usage-summary endpoint
    const cookieVal = buildCookieFromToken(token);
    if (!cookieVal) {
      return {
        usage: {
          ...meta,
          status: "error",
          source,
          windows: [],
          message: "Could not authenticate with Cursor API. Provide WorkosCursorSessionToken in Preferences.",
        },
      };
    }

    const res = await fetch("https://cursor.com/api/usage-summary", {
      method: "GET",
      headers: {
        Cookie: `WorkosCursorSessionToken=${cookieVal}`,
        Accept: "application/json",
        "User-Agent": "ai-limit-raycast/1.0",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 429) {
      return {
        backoffMs: 15 * 60_000,
        usage: {
          ...meta,
          status: "error",
          source,
          windows: [],
          message: "Rate limited by Cursor (HTTP 429). Backing off before retrying.",
        },
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        usage: {
          ...meta,
          status: "error",
          source,
          windows: [],
          message: `Cursor auth rejected (HTTP ${res.status}). Re-login to Cursor or update token.`,
        },
      };
    }

    if (!res.ok) {
      return {
        usage: {
          ...meta,
          status: "error",
          source,
          windows: [],
          message: `Cursor usage endpoint returned HTTP ${res.status}.`,
        },
      };
    }

    const data = (await res.json()) as CursorUsageSummaryResponse;
    return { usage: parseUsageSummary(data, source) };
  } catch (err) {
    return {
      usage: {
        ...meta,
        status: "error",
        source,
        windows: [],
        message: err instanceof Error ? err.message : "Failed to fetch Cursor usage.",
      },
    };
  }
}
