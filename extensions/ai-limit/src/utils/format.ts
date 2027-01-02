import { Color } from "@raycast/api";
import type { ProviderUsage, QuotaWindow } from "../types";

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export function clampFraction(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function makePercentWindow(params: {
  id: string;
  label: string;
  fullLabel: string;
  usedPercent: number;
  resetsAt?: string;
  primary?: boolean;
  used?: number;
  limit?: number;
  remaining?: number;
  unit?: "usd" | "requests" | "credits";
}): QuotaWindow {
  const usedPercent = clampPercent(params.usedPercent);
  return {
    id: params.id,
    label: params.label,
    fullLabel: params.fullLabel,
    usedPercent,
    remainingPercent: clampPercent(100 - usedPercent),
    resetsAt: params.resetsAt,
    primary: params.primary,
    used: params.used,
    limit: params.limit,
    remaining: params.remaining,
    unit: params.unit,
  };
}

export function formatCurrency(amount: number): string {
  const abs = Math.abs(amount);
  const digits = abs >= 100 ? 0 : 2;
  return `${amount < 0 ? "-" : ""}$${abs.toFixed(digits)}`;
}

export function formatPercent(value: number): string {
  return `${Math.round(clampPercent(value))}%`;
}

export function formatCountdown(resetsAt?: string): string | undefined {
  if (!resetsAt) return undefined;
  const target = new Date(resetsAt).getTime();
  if (!Number.isFinite(target)) return undefined;
  const diffMs = target - Date.now();
  if (diffMs <= 0) return "Resetting soon";
  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

export function formatRelativeAge(timestamp?: number): string {
  if (!timestamp) return "Never";
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function formatWindowValue(window: QuotaWindow, showRemaining: boolean): string {
  if (window.unit === "usd" && window.remaining !== undefined) {
    return formatCurrency(window.remaining);
  }
  if (window.unit === "usd" && window.used !== undefined && window.limit === undefined) {
    return `${formatCurrency(window.used)} used`;
  }
  if (window.usedPercent !== undefined) {
    const pct = showRemaining ? (window.remainingPercent ?? 100 - window.usedPercent) : window.usedPercent;
    return formatPercent(pct);
  }
  if (window.remaining !== undefined && window.limit !== undefined) {
    return `${Math.round(window.remaining)} / ${Math.round(window.limit)}`;
  }
  return "N/A";
}

export function getWindowFraction(window: QuotaWindow, showRemaining: boolean): number | undefined {
  if (window.usedPercent !== undefined) {
    const pct = showRemaining ? (window.remainingPercent ?? 100 - window.usedPercent) : window.usedPercent;
    return clampFraction(pct / 100);
  }
  if (window.limit !== undefined && window.limit > 0) {
    if (window.remaining !== undefined && showRemaining) {
      return clampFraction(window.remaining / window.limit);
    }
    if (window.used !== undefined) {
      const usedFrac = window.used / window.limit;
      return clampFraction(showRemaining ? 1 - usedFrac : usedFrac);
    }
  }
  return undefined;
}

export function getQuotaColor(window: QuotaWindow): Color {
  if (window.unit === "usd" && window.remaining !== undefined && window.limit === undefined) {
    if (window.remaining <= 1) return Color.Red;
    if (window.remaining <= 5) return Color.Orange;
    return Color.Green;
  }
  const remainingPct =
    window.remainingPercent ??
    (window.usedPercent !== undefined ? 100 - window.usedPercent : undefined) ??
    (window.remaining !== undefined && window.limit ? (window.remaining / window.limit) * 100 : undefined);
  if (remainingPct === undefined) return Color.SecondaryText;
  if (remainingPct <= 15) return Color.Red;
  if (remainingPct <= 35) return Color.Orange;
  return Color.Green;
}

export function formatProgressBar(usedPercent: number, width = 12): string {
  const clamped = clampPercent(usedPercent);
  const filled = Math.round((clamped / 100) * width);
  return `${"█".repeat(filled)}${"░".repeat(Math.max(0, width - filled))}`;
}

/** Unique key of a usage row (provider id for the default account). */
export function getUsageKey(provider: ProviderUsage): string {
  return provider.accountKey ?? provider.id;
}

/** Full provider name, with the account label when it is an added account. */
export function getDisplayName(provider: ProviderUsage): string {
  return provider.accountLabel ? `${provider.name} — ${provider.accountLabel}` : provider.name;
}

/** Short provider name for compact widgets, with the account label when it is an added account. */
export function getShortDisplayName(provider: ProviderUsage): string {
  return provider.accountLabel ? `${provider.shortName} ${provider.accountLabel}` : provider.shortName;
}

/** Title and subtitle of a widget card that has no quota to show: surfaces load and provider errors. */
export function getWidgetEmptyState(
  providers: ProviderUsage[],
  loadError?: string,
): { title: string; subtitle: string } {
  if (loadError) {
    return { title: "Couldn't load AI limits", subtitle: loadError };
  }
  const failed = providers.find((p) => p.status === "error" || p.status === "stale");
  if (failed) {
    return {
      title: `${getShortDisplayName(failed)} limits unavailable`,
      subtitle: failed.message ?? "Open the dashboard for details",
    };
  }
  return {
    title: "No AI Quotas Connected",
    subtitle: "Click to open Dashboard or set API keys in Preferences",
  };
}

export function formatProviderSummary(provider: ProviderUsage, showRemaining: boolean): string {
  const name = getDisplayName(provider);
  if (provider.windows.length === 0) {
    return `${name}: ${provider.message ?? provider.status}`;
  }
  const parts = provider.windows.map((w) => {
    const val = formatWindowValue(w, showRemaining);
    const suffix = w.unit === "usd" ? "" : showRemaining ? " left" : " used";
    const reset = formatCountdown(w.resetsAt);
    return `${w.label}: ${val}${suffix}${reset ? ` (resets ${reset})` : ""}`;
  });
  return `${name}${provider.plan ? ` (${provider.plan})` : ""} — ${parts.join(" | ")}`;
}

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json = Buffer.from(padded, "base64").toString("utf8");
    const parsed = JSON.parse(json);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function safeIsoFromUnknown(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) {
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d.toISOString() : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    // Distinguish Unix seconds vs milliseconds
    const ms = value > 1e12 ? value : value * 1000;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toISOString() : undefined;
  }
  return undefined;
}
