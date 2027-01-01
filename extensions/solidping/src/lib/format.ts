// Pure formatting helpers (no Raycast dependency).

import { Check, CheckStatus, CreateCheckInput } from "./types";

export const STATUS_LABELS: Record<string, string> = {
  up: "Up",
  down: "Down",
  degraded: "Degraded",
  warning: "Warning",
  validating: "Validating",
  created: "Pending",
  stale: "No Data",
  paused: "Paused",
};

/** Status shown for a check: a disabled check is "paused" whatever its last status. */
export function displayStatus(check: Pick<Check, "status" | "enabled">): CheckStatus {
  if (!check.enabled) return "paused";
  return (check.status || "created").toLowerCase();
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status.toLowerCase()] ?? capitalize(status);
}

/** True when the check needs attention (down, degraded or warning). */
export function isFailing(check: Pick<Check, "status" | "enabled">): boolean {
  return ["down", "degraded", "warning"].includes(displayStatus(check));
}

/** "00:01:00" -> "1m", "01:00:00" -> "1h", "00:00:30" -> "30s". */
export function formatPeriod(period: string | undefined): string {
  if (!period) return "";
  const match = /^(?:(\d+)\.)?(\d+):(\d+):(\d+)$/.exec(period);
  if (!match) return period;
  const [, days, h, m, s] = match.map((v) => Number(v ?? 0));
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s) parts.push(`${s}s`);
  return parts.join(" ") || "0s";
}

export function formatDuration(ms: number | undefined): string {
  if (ms === undefined || ms === null) return "";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

/** What a check watches: its URL, host[:port] or domain. */
export function checkTarget(check: Pick<Check, "config" | "targetHost">): string {
  const config = check.config ?? {};
  for (const key of ["url", "domain", "host"]) {
    const value = config[key];
    if (typeof value === "string" && value) {
      if (key === "host" && config.port) return `${value}:${config.port}`;
      return value;
    }
  }
  return check.targetHost ?? "";
}

export function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

export interface CheckTypeOption {
  value: string;
  title: string;
  placeholder: string;
  /** Default period; the server enforces a minimum per type (1h for SSL, 6h for domains). */
  defaultPeriod: string;
  /** Builds the check config from the user's target, or throws a user-facing message. */
  config: (target: string) => Record<string, unknown>;
}

const stripScheme = (value: string) => value.replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "");

export const CHECK_TYPES: CheckTypeOption[] = [
  {
    value: "http",
    defaultPeriod: "00:01:00",
    title: "HTTP(S)",
    placeholder: "https://example.com/health",
    config: (target) => ({ url: /^https?:\/\//i.test(target) ? target : `https://${target}` }),
  },
  {
    value: "tcp",
    defaultPeriod: "00:01:00",
    title: "TCP Port",
    placeholder: "example.com:443",
    config: (target) => {
      const match = /^\[?([^\]]+?)\]?:(\d{1,5})$/.exec(stripScheme(target));
      if (!match) throw new Error("Use host:port, for example example.com:443");
      return { host: match[1], port: Number(match[2]) };
    },
  },
  {
    value: "icmp",
    defaultPeriod: "00:01:00",
    title: "Ping (ICMP)",
    placeholder: "example.com",
    config: (target) => ({ host: stripScheme(target) }),
  },
  {
    value: "dns",
    defaultPeriod: "00:05:00",
    title: "DNS",
    placeholder: "example.com",
    config: (target) => ({ host: stripScheme(target) }),
  },
  {
    value: "ssl",
    defaultPeriod: "24:00:00",
    title: "SSL Certificate",
    placeholder: "example.com",
    config: (target) => ({ host: stripScheme(target) }),
  },
  {
    value: "domain",
    defaultPeriod: "24:00:00",
    title: "Domain Expiry",
    placeholder: "example.com",
    config: (target) => ({ domain: stripScheme(target) }),
  },
];

export const PERIODS: { value: string; title: string }[] = [
  { value: "00:00:30", title: "Every 30 seconds" },
  { value: "00:01:00", title: "Every minute" },
  { value: "00:05:00", title: "Every 5 minutes" },
  { value: "00:15:00", title: "Every 15 minutes" },
  { value: "01:00:00", title: "Every hour" },
  { value: "06:00:00", title: "Every 6 hours" },
  { value: "24:00:00", title: "Every day" },
];

export function buildCreateCheckInput(values: {
  name?: string;
  type: string;
  target: string;
  period: string;
}): CreateCheckInput {
  const option = CHECK_TYPES.find((t) => t.value === values.type);
  if (!option) throw new Error(`Unsupported check type: ${values.type}`);
  const target = values.target.trim();
  if (!target) throw new Error("The target is required");
  const input: CreateCheckInput = { type: option.value, config: option.config(target), period: values.period };
  const name = values.name?.trim();
  if (name) input.name = name;
  return input;
}
