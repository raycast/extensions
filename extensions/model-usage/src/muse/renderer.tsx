import type { QuotaSummary } from "../agents/quota-windows.tsx";
import { getQuotaAccessory, renderQuotaDetail } from "../agents/quota-windows.tsx";
import type { Accessory } from "../agents/types.ts";
import { getLoadingAccessory, getNoDataAccessory, renderErrorOrNoData } from "../agents/ui.tsx";
import type { MuseError, MuseUsage, MuseWindow } from "./types.ts";

function window(label: string, value: MuseWindow | null, reported: boolean): QuotaSummary["windows"][number] {
  // Muse omits a window it hasn't metered yet; with the usage block present, that means untouched.
  if (!value) return reported ? { label, remaining: 100 } : { label, remaining: null, note: "Idle" };
  return { label, remaining: 100 - value.usedPercent, resetsAt: value.resetsAt };
}

function summarize(usage: MuseUsage): QuotaSummary {
  return {
    account: usage.email,
    plan: usage.plan,
    windows: [
      window("5h Limit", usage.session, usage.usageReported),
      window("Weekly Limit", usage.weekly, usage.usageReported),
    ],
    extras: usage.requiresPayment ? [{ label: "Billing", value: "Add a payment method" }] : [],
  };
}

export function renderMuseDetail(usage: MuseUsage | null, error: MuseError | null): React.ReactNode {
  return renderErrorOrNoData(usage, error) ?? renderQuotaDetail(summarize(usage as MuseUsage));
}

export function getMuseAccessory(usage: MuseUsage | null, error: MuseError | null, isLoading: boolean): Accessory {
  if (isLoading) return getLoadingAccessory("Muse Code");
  if (error) {
    const text: Record<MuseError["type"], string> = {
      not_configured: "Not Configured",
      no_subscription: "No Subscription",
      unauthorized: "Login Expired",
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
