import { PROVIDER_META, type ExtensionPrefs, type ProviderUsage, type QuotaWindow, type UsageSource } from "../types";
import { findGitHubToken } from "../utils/credentials";
import { makePercentWindow, safeIsoFromUnknown } from "../utils/format";
import type { FetchResult } from "./claude";

interface CopilotSnapshot {
  entitlement?: number;
  remaining?: number;
  percent_remaining?: number;
  unlimited?: boolean;
  overage_permitted?: boolean;
}

interface CopilotUserResponse {
  copilot_plan?: string;
  access_type_sku?: string;
  quota_reset_date?: string;
  quota_reset_date_utc?: string;
  quota_snapshots?: {
    premium_interactions?: CopilotSnapshot;
    chat?: CopilotSnapshot;
    completions?: CopilotSnapshot;
  };
}

function addSnapshotWindow(
  windows: QuotaWindow[],
  id: string,
  label: string,
  fullLabel: string,
  snap: CopilotSnapshot | undefined,
  resetsAt: string | undefined,
  primary: boolean,
): void {
  if (!snap || snap.unlimited) return;

  const hasCounts = typeof snap.entitlement === "number" && snap.entitlement > 0 && typeof snap.remaining === "number";
  const usedPercent =
    typeof snap.percent_remaining === "number"
      ? 100 - snap.percent_remaining
      : hasCounts
        ? ((snap.entitlement! - snap.remaining!) / snap.entitlement!) * 100
        : undefined;

  if (usedPercent === undefined) return;

  windows.push(
    makePercentWindow({
      id,
      label,
      fullLabel,
      usedPercent,
      used: hasCounts ? snap.entitlement! - snap.remaining! : undefined,
      limit: hasCounts ? snap.entitlement : undefined,
      remaining: hasCounts ? snap.remaining : undefined,
      unit: hasCounts ? "requests" : undefined,
      resetsAt,
      primary,
    }),
  );
}

export async function fetchCopilotUsage(prefs: ExtensionPrefs): Promise<FetchResult> {
  const meta = PROVIDER_META.copilot;
  const prefToken = prefs.githubToken?.trim();
  const token = prefToken || (await findGitHubToken());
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
    const res = await fetch("https://api.github.com/copilot_internal/user", {
      method: "GET",
      headers: {
        Authorization: `token ${token}`,
        Accept: "application/json",
        "Editor-Version": "vscode/1.96.0",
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
          message: "Rate limited by GitHub Copilot (HTTP 429). Backing off before retrying.",
        },
      };
    }

    if (res.status === 401 || res.status === 403 || res.status === 404) {
      return {
        usage: {
          ...meta,
          status: "error",
          source,
          windows: [],
          message: `GitHub Copilot access rejected (HTTP ${res.status}). Ensure the token has Copilot access.`,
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
          message: `GitHub Copilot endpoint returned HTTP ${res.status}.`,
        },
      };
    }

    const data = (await res.json()) as CopilotUserResponse;
    const resetsAt = safeIsoFromUnknown(data.quota_reset_date_utc ?? data.quota_reset_date);
    const windows: QuotaWindow[] = [];

    addSnapshotWindow(
      windows,
      "premium",
      "Premium",
      "Monthly Premium Interactions",
      data.quota_snapshots?.premium_interactions,
      resetsAt,
      true,
    );
    addSnapshotWindow(
      windows,
      "chat",
      "Chat",
      "Monthly Chat Quota",
      data.quota_snapshots?.chat,
      resetsAt,
      windows.length === 0,
    );
    addSnapshotWindow(
      windows,
      "completions",
      "Inline",
      "Monthly Completions Quota",
      data.quota_snapshots?.completions,
      resetsAt,
      windows.length === 0,
    );

    const metadata: ProviderUsage["metadata"] = [];
    if (data.quota_snapshots?.chat?.unlimited) metadata.push({ label: "Chat", value: "Unlimited" });
    if (data.quota_snapshots?.completions?.unlimited) metadata.push({ label: "Completions", value: "Unlimited" });

    return {
      usage: {
        ...meta,
        status: windows.length > 0 || metadata.length > 0 ? "ok" : "error",
        source,
        plan: data.copilot_plan ? data.copilot_plan.replace(/_/g, " ").toUpperCase() : undefined,
        windows,
        metadata: metadata.length > 0 ? metadata : undefined,
        updatedAt: Date.now(),
        message:
          windows.length === 0 && metadata.length > 0
            ? "All Copilot quotas are unlimited."
            : windows.length === 0
              ? "No quota snapshots returned by GitHub Copilot."
              : undefined,
      },
    };
  } catch (err) {
    return {
      usage: {
        ...meta,
        status: "error",
        source,
        windows: [],
        message: err instanceof Error ? err.message : "Failed to fetch GitHub Copilot usage.",
      },
    };
  }
}
