import { PROVIDER_META, type ExtensionPrefs, type ProviderUsage, type QuotaWindow, type UsageSource } from "../types";
import { findClaudeToken } from "../utils/credentials";
import { makePercentWindow, safeIsoFromUnknown } from "../utils/format";

export interface FetchResult {
  usage: ProviderUsage;
  backoffMs?: number;
}

interface ClaudeWindowPayload {
  utilization?: number;
  resets_at?: string | number | null;
}

interface ClaudeUsageResponse {
  five_hour?: ClaudeWindowPayload | null;
  seven_day?: ClaudeWindowPayload | null;
  seven_day_oauth_apps?: ClaudeWindowPayload | null;
  seven_day_opus?: ClaudeWindowPayload | null;
  seven_day_sonnet?: ClaudeWindowPayload | null;
}

export async function fetchClaudeUsage(prefs: ExtensionPrefs): Promise<FetchResult> {
  const meta = PROVIDER_META.claude;
  const prefToken = prefs.claudeToken?.trim();
  const token = prefToken || (await findClaudeToken());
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
    const res = await fetch("https://api.anthropic.com/api/oauth/usage", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "anthropic-beta": "oauth-2025-04-20",
        Accept: "application/json",
        "User-Agent": "ai-limit-raycast/1.0",
      },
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
          message: "Rate limited by Anthropic (HTTP 429). Backing off before retrying.",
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
          message: `Auth rejected (HTTP ${res.status}). Re-login via \`claude\` or update token in Preferences.`,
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
          message: `Anthropic usage endpoint returned HTTP ${res.status}.`,
        },
      };
    }

    const data = (await res.json()) as ClaudeUsageResponse;
    const windows: QuotaWindow[] = [];

    if (typeof data.five_hour?.utilization === "number") {
      windows.push(
        makePercentWindow({
          id: "5h",
          label: "5h",
          fullLabel: "5-hour Session Window",
          usedPercent: data.five_hour.utilization,
          resetsAt: safeIsoFromUnknown(data.five_hour.resets_at),
          primary: true,
        }),
      );
    }

    if (typeof data.seven_day?.utilization === "number") {
      windows.push(
        makePercentWindow({
          id: "7d",
          label: "7d",
          fullLabel: "7-day Weekly Window",
          usedPercent: data.seven_day.utilization,
          resetsAt: safeIsoFromUnknown(data.seven_day.resets_at),
        }),
      );
    }

    if (typeof data.seven_day_sonnet?.utilization === "number") {
      windows.push(
        makePercentWindow({
          id: "7d-sonnet",
          label: "Sonnet",
          fullLabel: "7-day Sonnet Window",
          usedPercent: data.seven_day_sonnet.utilization,
          resetsAt: safeIsoFromUnknown(data.seven_day_sonnet.resets_at),
        }),
      );
    }

    if (typeof data.seven_day_opus?.utilization === "number") {
      windows.push(
        makePercentWindow({
          id: "7d-opus",
          label: "Opus",
          fullLabel: "7-day Opus Window",
          usedPercent: data.seven_day_opus.utilization,
          resetsAt: safeIsoFromUnknown(data.seven_day_opus.resets_at),
        }),
      );
    }

    return {
      usage: {
        ...meta,
        status: windows.length > 0 ? "ok" : "error",
        source,
        windows,
        updatedAt: Date.now(),
        message: windows.length === 0 ? "No quota windows returned by Anthropic API." : undefined,
      },
    };
  } catch (err) {
    return {
      usage: {
        ...meta,
        status: "error",
        source,
        windows: [],
        message: err instanceof Error ? err.message : "Failed to fetch Claude usage.",
      },
    };
  }
}
