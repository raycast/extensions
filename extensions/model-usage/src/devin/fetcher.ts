import { httpFetch } from "../agents/http.ts";
import type { DevinError, DevinQuota, DevinUsage } from "./types.ts";

/** The status call the Devin CLI and desktop app make; it reports the daily and weekly quota. */
const DEVIN_USER_STATUS_API = "https://server.codeium.com/exa.seat_management_pb.SeatManagementService/GetUserStatus";
const CLIENT_VERSION = "1.108.2";
const UNAUTHORIZED_MESSAGE = "Devin sign-in expired. Run `devin auth login` or update the token in extension settings.";

type Result = { usage: DevinUsage | null; error: DevinError | null };

function toNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

/**
 * Proto3 JSON leaves out zero values, so a window with a reset time but no percentage has none
 * left. A percentage that is present but unreadable means the format changed.
 */
function quota(status: Record<string, unknown>, remainingKey: string, resetKey: string): DevinQuota | null | "invalid" {
  const reset = toNumber(status[resetKey]);
  const resetsAt = reset ? new Date(reset * 1000).toISOString() : null;
  const raw = status[remainingKey];
  if (raw === undefined || raw === null) return resetsAt ? { remainingPercent: 0, resetsAt } : null;
  const remaining = toNumber(raw);
  if (remaining === undefined) return "invalid";
  return { remainingPercent: Math.min(100, Math.max(0, remaining)), resetsAt };
}

export function parseDevinResponse(data: unknown): Result {
  const userStatus = (data as { userStatus?: unknown } | null)?.userStatus;
  if (!userStatus || typeof userStatus !== "object") {
    return { usage: null, error: { type: "parse_error", message: "Devin returned an unexpected response." } };
  }
  const user = userStatus as Record<string, unknown>;
  const planStatus = (user.planStatus ?? {}) as Record<string, unknown>;
  const planInfo = (planStatus.planInfo ?? {}) as Record<string, unknown>;

  let daily = quota(planStatus, "dailyQuotaRemainingPercent", "dailyQuotaResetAtUnix");
  let weekly = quota(planStatus, "weeklyQuotaRemainingPercent", "weeklyQuotaResetAtUnix");
  if (daily === "invalid" || weekly === "invalid") {
    return { usage: null, error: { type: "parse_error", message: "Devin returned quotas in an unexpected format." } };
  }
  // A plan that hides its daily quota still meters it; with no weekly window it stands in for the week.
  if (planInfo.hideDailyQuota === true) {
    weekly = weekly ?? (daily ? { ...daily, resetsAt: null } : null);
    daily = null;
  }

  const overageMicros = toNumber(planStatus.overageBalanceMicros);
  return {
    usage: {
      email: typeof user.email === "string" && user.email ? user.email : null,
      plan: typeof planInfo.planName === "string" && planInfo.planName ? planInfo.planName : null,
      daily,
      weekly,
      overageBalance: overageMicros === undefined ? null : Math.max(0, overageMicros) / 1_000_000,
    },
    error: null,
  };
}

export async function fetchDevinUsage(apiKey: string): Promise<Result> {
  const response = await httpFetch({
    url: DEVIN_USER_STATUS_API,
    method: "POST",
    headers: { "Content-Type": "application/json", "Connect-Protocol-Version": "1" },
    body: JSON.stringify({
      metadata: {
        apiKey,
        ideName: "devin",
        ideVersion: CLIENT_VERSION,
        extensionName: "devin",
        extensionVersion: CLIENT_VERSION,
        locale: "en",
      },
    }),
    unauthorizedMessage: UNAUTHORIZED_MESSAGE,
    forbiddenMessage: UNAUTHORIZED_MESSAGE,
  });
  if (response.error) return { usage: null, error: response.error };
  return parseDevinResponse(response.data);
}
