import { z } from "zod";

import { getRemainingPercentOrNull } from "../agents/format.ts";
import { httpFetch } from "../agents/http.ts";
import { quotaNumber, type QuotaResult, type QuotaSummary } from "../agents/quota-data.ts";

const snapshot = z.object({
  has_quota: z.boolean().nullish(),
  unlimited: z.boolean().nullish(),
  entitlement: quotaNumber.nullish(),
  remaining: quotaNumber.nullish(),
  quota_remaining: quotaNumber.nullish(),
  percent_remaining: quotaNumber.nullish(),
  credits_used: quotaNumber.nullish(),
});
const legacy = z.object({ completions: quotaNumber.nullish(), chat: quotaNumber.nullish() });
const schema = z.object({
  login: z.string().nullish(),
  copilot_plan: z.string().nullish(),
  quota_reset_date: z.string().nullish(),
  quota_snapshots: z
    .object({ premium_interactions: snapshot.nullish(), chat: snapshot.nullish(), completions: snapshot.nullish() })
    .nullish(),
  monthly_quotas: legacy.nullish(),
  limited_user_quotas: legacy.nullish(),
});

export function parseCopilotResponse(data: unknown): QuotaResult {
  const result = schema.safeParse(data);
  const invalid = {
    usage: null,
    error: {
      type: "parse_error",
      message: "GitHub returned no usable Copilot quotas. Check that this account has Copilot access.",
    },
  } as const;
  if (!result.success) return invalid;
  const user = result.data;
  const usage: QuotaSummary = {
    plan: user.copilot_plan?.replace(/[_-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    account: user.login,
    windows: [],
    extras: [],
  };
  for (const [key, label] of [
    ["premium_interactions", "AI Credits"],
    ["chat", "Chat"],
    ["completions", "Completions"],
  ] as const) {
    const meter = user.quota_snapshots?.[key];
    if (key === "premium_interactions" && meter?.credits_used != null && (meter.credits_used > 0 || meter.unlimited)) {
      usage.extras?.push({ label: "Credits Used", value: String(meter.credits_used) });
      usage.fallback = `${meter.credits_used} used`;
    }
    if (meter?.unlimited) {
      usage.windows.push({ label, remaining: null, note: "Unlimited" });
      continue;
    }
    // Free accounts can have a placeholder 0% premium snapshot with no entitlement.
    if (meter?.has_quota === false) continue;
    const total = meter?.entitlement ?? (key !== "premium_interactions" ? user.monthly_quotas?.[key] : null);
    const left =
      meter?.remaining ??
      meter?.quota_remaining ??
      (key !== "premium_interactions" ? user.limited_user_quotas?.[key] : null);
    if (total != null && total <= 0) continue;
    const percent =
      meter?.percent_remaining ?? (left != null && total != null ? getRemainingPercentOrNull(left, total) : null);
    if (percent == null || percent < 0 || percent > 100) continue;
    usage.windows.push({ label, remaining: percent, resetsAt: user.quota_reset_date });
    if (key === "premium_interactions" && left != null && total != null)
      usage.extras?.push({ label: "Credit Balance", value: `${left} / ${total}` });
  }
  if (!usage.windows.length && !usage.extras?.length) return invalid;
  return { usage, error: null };
}

export async function fetchCopilotUsage(token: string): Promise<QuotaResult> {
  if (!token)
    return {
      usage: null,
      error: {
        type: "not_configured",
        message: "Sign in with `gh auth login` or OpenCode, or set a GitHub Copilot token in extension preferences.",
      },
    };
  const message = "GitHub denied access to Copilot usage. Check this account's Copilot access and sign in again.";
  const { data, error } = await httpFetch({
    url: "https://api.github.com/copilot_internal/user",
    token,
    headers: { Accept: "application/json", "User-Agent": "Raycast-Model-Usage" },
    unauthorizedMessage: message,
    forbiddenMessage: message,
  });
  return error ? { usage: null, error } : parseCopilotResponse(data);
}
