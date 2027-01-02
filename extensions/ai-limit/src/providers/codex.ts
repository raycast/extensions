import { PROVIDER_META, type ExtensionPrefs, type ProviderUsage, type QuotaWindow, type UsageSource } from "../types";
import { findCodexCredentials } from "../utils/credentials";
import { makePercentWindow, safeIsoFromUnknown } from "../utils/format";
import type { FetchResult } from "./claude";

interface CodexWindowPayload {
  used_percent?: number;
  limit_window_seconds?: number;
  reset_after_seconds?: number;
  reset_at?: number | string;
}

interface CodexUsageResponse {
  plan_type?: string;
  rate_limit?: {
    allowed?: boolean;
    limit_reached?: boolean;
    primary_window?: CodexWindowPayload | null;
    secondary_window?: CodexWindowPayload | null;
  } | null;
  credits?: {
    has_credits?: boolean;
    unlimited?: boolean;
    balance?: string | number | null;
  } | null;
}

function windowDurationLabel(seconds?: number, fallback = "Window"): string {
  if (!seconds || !Number.isFinite(seconds)) return fallback;
  const hours = seconds / 3600;
  if (hours <= 6) return "5h";
  if (hours <= 30) return "24h";
  if (hours <= 24 * 8) return "7d";
  return `${Math.round(hours / 24)}d`;
}

function resolveResetIso(win: CodexWindowPayload): string | undefined {
  const fromResetAt = safeIsoFromUnknown(win.reset_at);
  if (fromResetAt) return fromResetAt;
  if (typeof win.reset_after_seconds === "number" && win.reset_after_seconds > 0) {
    return new Date(Date.now() + win.reset_after_seconds * 1000).toISOString();
  }
  return undefined;
}

export async function fetchCodexUsage(prefs: ExtensionPrefs): Promise<FetchResult> {
  const meta = PROVIDER_META.codex;
  const prefToken = prefs.codexToken?.trim();
  const localCreds = prefToken ? undefined : findCodexCredentials();
  const token = prefToken || localCreds?.accessToken;
  // With a manual token, never borrow the account id of the locally logged-in account.
  const accountId = prefs.codexAccountId?.trim() || (prefToken ? undefined : localCreds?.accountId);
  const source: UsageSource = prefToken ? "api-key" : "local-cli";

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

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "User-Agent": "ai-limit-raycast/1.0",
    };
    if (accountId) {
      headers["ChatGPT-Account-Id"] = accountId;
    }

    const res = await fetch("https://chatgpt.com/backend-api/wham/usage", {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const backoffMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 15 * 60_000;
      return {
        backoffMs,
        usage: {
          ...meta,
          status: "error",
          source,
          windows: [],
          message: "Rate limited by ChatGPT/Codex (HTTP 429). Backing off before retrying.",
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
          message: `Auth rejected (HTTP ${res.status}). Run \`codex login\` or update token in Preferences.`,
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
          message: `Codex usage endpoint returned HTTP ${res.status}.`,
        },
      };
    }

    const data = (await res.json()) as CodexUsageResponse;
    const windows: QuotaWindow[] = [];

    const primary = data.rate_limit?.primary_window;
    if (typeof primary?.used_percent === "number") {
      const short = windowDurationLabel(primary.limit_window_seconds, "5h");
      windows.push(
        makePercentWindow({
          id: "primary",
          label: short,
          fullLabel: `Primary Window (${short})`,
          usedPercent: primary.used_percent,
          resetsAt: resolveResetIso(primary),
          primary: true,
        }),
      );
    }

    const secondary = data.rate_limit?.secondary_window;
    if (typeof secondary?.used_percent === "number") {
      const short = windowDurationLabel(secondary.limit_window_seconds, "7d");
      windows.push(
        makePercentWindow({
          id: "secondary",
          label: short,
          fullLabel: `Secondary Window (${short})`,
          usedPercent: secondary.used_percent,
          resetsAt: resolveResetIso(secondary),
        }),
      );
    }

    const metadata: ProviderUsage["metadata"] = [];
    if (data.rate_limit?.limit_reached) {
      metadata.push({ label: "Limit Reached", value: "Yes" });
    }
    if (data.credits?.balance !== undefined && data.credits?.balance !== null) {
      metadata.push({ label: "Credits Balance", value: String(data.credits.balance) });
    }

    return {
      usage: {
        ...meta,
        status: windows.length > 0 ? "ok" : "error",
        source,
        plan: data.plan_type ? data.plan_type.toUpperCase() : undefined,
        windows,
        metadata: metadata.length > 0 ? metadata : undefined,
        updatedAt: Date.now(),
        message: windows.length === 0 ? "No rate-limit windows returned by Codex API." : undefined,
      },
    };
  } catch (err) {
    return {
      usage: {
        ...meta,
        status: "error",
        source,
        windows: [],
        message: err instanceof Error ? err.message : "Failed to fetch Codex usage.",
      },
    };
  }
}
