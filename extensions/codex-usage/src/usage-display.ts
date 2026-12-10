import type { Usage, UsageWindow } from "./codex.ts";

export const usageUrl = "https://chatgpt.com/codex/settings/usage";
export const setupUrl = "https://developers.openai.com/codex/cli";
export const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
export const creditNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
export const tokenNumber = new Intl.NumberFormat();
export const weeklyMinutes = 7 * 24 * 60;

export function dialPercent(fraction: number): string {
  if (!Number.isFinite(fraction)) return "—";
  return `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
}

export function resetCountdown(window: UsageWindow, now: number) {
  if (window.resetsAt === undefined) return;
  const seconds = Math.max(0, window.resetsAt - now / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const duration = (window.duration ?? 0) * 60;
  const fraction = duration > 0 && Number.isFinite(duration) ? Math.min(1, seconds / duration) : undefined;

  if (seconds === 0) return { label: "Due", short: "Due", fraction };
  if (days) {
    return { label: hours ? `${days}d ${hours}h` : `${days}d`, short: days > 99 ? ">99d" : `${days}d`, fraction };
  }
  if (hours) return { label: minutes ? `${hours}h ${minutes}m` : `${hours}h`, short: `${hours}h`, fraction };
  const label = minutes ? `${minutes}m` : "<1m";
  return { label, short: label, fraction };
}

export function creditBalance(balance: number | "unlimited") {
  return balance === "unlimited" ? "Unlimited" : creditNumber.format(balance);
}

export function windowTitle({ id, duration }: UsageWindow): string {
  if (!duration) return id === "primary" ? "Plan left" : "Secondary left";
  if (duration === weeklyMinutes) return "Weekly left";
  if (duration % (24 * 60) === 0) return `${duration / (24 * 60)}d left`;
  if (duration % 60 === 0) return `${duration / 60}h left`;
  return `${duration}m left`;
}

export function quotaStatus(data?: Usage): { title: string; subtitle: string } {
  if (data?.status === "invalid-path") {
    return { title: "Check Codex Paths", subtitle: "Use absolute paths in Extension Settings." };
  }
  if (data?.status === "missing-codex") {
    return { title: "Codex Not Found", subtitle: "Install Codex or set its executable path." };
  }
  if (data?.rateStatus === "sign-in") {
    return { title: "Sign In to Codex", subtitle: "Use your ChatGPT account in Codex." };
  }
  if (data?.rateStatus === "api-key") {
    return { title: "API Key Mode", subtitle: "Plan quotas require a ChatGPT login." };
  }
  return { title: "Usage Unavailable", subtitle: "Check your Codex sign-in and refresh." };
}
