import type { QuotaSummary } from "../agents/quota-windows.tsx";
import { getQuotaAccessory, renderQuotaDetail } from "../agents/quota-windows.tsx";
import type { Accessory } from "../agents/types.ts";
import { getLoadingAccessory, getNoDataAccessory, renderErrorOrNoData } from "../agents/ui.tsx";
import type { DevinError, DevinUsage } from "./types.ts";

function summarize(usage: DevinUsage): QuotaSummary {
  const windows: QuotaSummary["windows"] = [];
  if (usage.daily) {
    windows.push({ label: "Daily Quota", remaining: usage.daily.remainingPercent, resetsAt: usage.daily.resetsAt });
  }
  if (usage.weekly) {
    windows.push({ label: "Weekly Quota", remaining: usage.weekly.remainingPercent, resetsAt: usage.weekly.resetsAt });
  }
  if (windows.length === 0) windows.push({ label: "Quota", remaining: null, note: "Not reported on this plan" });
  return {
    account: usage.email,
    plan: usage.plan,
    windows,
    extras:
      usage.overageBalance === null
        ? []
        : [{ label: "Extra Usage Balance", value: `$${usage.overageBalance.toFixed(2)}` }],
  };
}

export function renderDevinDetail(usage: DevinUsage | null, error: DevinError | null): React.ReactNode {
  return renderErrorOrNoData(usage, error) ?? renderQuotaDetail(summarize(usage as DevinUsage));
}

export function getDevinAccessory(usage: DevinUsage | null, error: DevinError | null, isLoading: boolean): Accessory {
  if (isLoading) return getLoadingAccessory("Devin");
  if (error) {
    const text: Record<DevinError["type"], string> = {
      not_configured: "Not Configured",
      unauthorized: "Token Expired",
      network_error: "Network Error",
      server_error: "Server Error",
      rate_limited: "Rate Limited",
      parse_error: "Error",
      unknown: "Error",
    };
    return { text: text[error.type], tooltip: error.message };
  }
  if (!usage) return getNoDataAccessory();
  return getQuotaAccessory(summarize(usage));
}
