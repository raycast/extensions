import { PROVIDER_META, type ExtensionPrefs, type ProviderUsage, type QuotaWindow } from "../types";
import { formatCurrency, makePercentWindow } from "../utils/format";
import type { FetchResult } from "./claude";

interface OpenRouterCreditsResponse {
  data?: {
    total_credits?: number;
    total_usage?: number;
  };
}

interface OpenRouterKeyResponse {
  data?: {
    label?: string;
    usage?: number;
    usage_daily?: number;
    usage_weekly?: number;
    usage_monthly?: number;
    limit?: number | null;
    limit_remaining?: number | null;
    is_free_tier?: boolean;
  };
}

export async function fetchOpenRouterUsage(prefs: ExtensionPrefs): Promise<FetchResult> {
  const meta = PROVIDER_META.openrouter;
  const apiKey = prefs.openrouterApiKey?.trim() || process.env.OPENROUTER_API_KEY?.trim();

  if (!apiKey) {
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
    const headers = {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
      "User-Agent": "ai-limit-raycast/1.0",
    };

    const [creditsRes, keyRes] = await Promise.allSettled([
      fetch("https://openrouter.ai/api/v1/credits", { headers, signal: AbortSignal.timeout(8000) }),
      fetch("https://openrouter.ai/api/v1/key", { headers, signal: AbortSignal.timeout(8000) }),
    ]);

    let creditsData: OpenRouterCreditsResponse["data"];
    let keyData: OpenRouterKeyResponse["data"];
    let rateLimited = false;
    let lastStatus = 0;

    if (creditsRes.status === "fulfilled") {
      lastStatus = creditsRes.value.status;
      if (creditsRes.value.status === 429) rateLimited = true;
      if (creditsRes.value.ok) {
        const json = (await creditsRes.value.json()) as OpenRouterCreditsResponse;
        creditsData = json.data;
      }
    }

    if (keyRes.status === "fulfilled") {
      lastStatus = lastStatus || keyRes.value.status;
      if (keyRes.value.status === 429) rateLimited = true;
      if (keyRes.value.ok) {
        const json = (await keyRes.value.json()) as OpenRouterKeyResponse;
        keyData = json.data;
      }
    }

    if (rateLimited && !creditsData && !keyData) {
      return {
        backoffMs: 10 * 60_000,
        usage: {
          ...meta,
          status: "error",
          source: "api-key",
          windows: [],
          message: "Rate limited by OpenRouter (HTTP 429). Backing off before retrying.",
        },
      };
    }

    if (!creditsData && !keyData) {
      return {
        usage: {
          ...meta,
          status: "error",
          source: "api-key",
          windows: [],
          message:
            lastStatus === 401 || lastStatus === 403
              ? `OpenRouter API key rejected (HTTP ${lastStatus}).`
              : `Could not fetch OpenRouter balance${lastStatus ? ` (HTTP ${lastStatus})` : ""}.`,
        },
      };
    }

    const windows: QuotaWindow[] = [];
    const metadata: ProviderUsage["metadata"] = [];

    if (typeof creditsData?.total_credits === "number" && typeof creditsData?.total_usage === "number") {
      const remaining = Math.max(0, creditsData.total_credits - creditsData.total_usage);
      const usedPercent =
        creditsData.total_credits > 0 ? (creditsData.total_usage / creditsData.total_credits) * 100 : 0;

      windows.push(
        makePercentWindow({
          id: "credits",
          label: "Balance",
          fullLabel: "Account Credit Balance",
          usedPercent,
          used: creditsData.total_usage,
          limit: creditsData.total_credits,
          remaining,
          unit: "usd",
          primary: true,
        }),
      );
      metadata.push({ label: "Total Credits", value: formatCurrency(creditsData.total_credits) });
      metadata.push({ label: "Total Used", value: formatCurrency(creditsData.total_usage) });
    }

    if (typeof keyData?.limit === "number" && keyData.limit > 0 && typeof keyData?.limit_remaining === "number") {
      const used = keyData.limit - keyData.limit_remaining;
      windows.push(
        makePercentWindow({
          id: "key-limit",
          label: "Key Limit",
          fullLabel: "API Key Spend Limit",
          usedPercent: (used / keyData.limit) * 100,
          used,
          limit: keyData.limit,
          remaining: keyData.limit_remaining,
          unit: "usd",
          primary: windows.length === 0,
        }),
      );
    } else if (windows.length === 0 && typeof keyData?.usage === "number") {
      windows.push({
        id: "key-usage",
        label: "Key Spend",
        fullLabel: "API Key Total Spend",
        used: keyData.usage,
        unit: "usd",
        primary: true,
      });
    }

    if (typeof keyData?.usage_daily === "number") {
      metadata.push({ label: "Spend Today", value: formatCurrency(keyData.usage_daily) });
    }
    if (typeof keyData?.usage_weekly === "number") {
      metadata.push({ label: "Spend 7d", value: formatCurrency(keyData.usage_weekly) });
    }
    if (typeof keyData?.usage_monthly === "number") {
      metadata.push({ label: "Spend 30d", value: formatCurrency(keyData.usage_monthly) });
    }

    return {
      usage: {
        ...meta,
        status: "ok",
        source: "api-key",
        plan: keyData?.is_free_tier ? "FREE TIER" : "PAYG",
        windows,
        metadata: metadata.length > 0 ? metadata : undefined,
        updatedAt: Date.now(),
      },
    };
  } catch (err) {
    return {
      usage: {
        ...meta,
        status: "error",
        source: "api-key",
        windows: [],
        message: err instanceof Error ? err.message : "Failed to fetch OpenRouter usage.",
      },
    };
  }
}
