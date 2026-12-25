import { LusorClient, LusorError, type ListedDevice } from "@lusor/sdk";
import { getPreferenceValues } from "@raycast/api";

export type LusorPreferences = {
  apiKey?: string;
};

export function workspaceKey() {
  return getPreferenceValues<LusorPreferences>().apiKey?.trim() ?? "";
}

export function createClient() {
  const apiKey = workspaceKey();
  return apiKey ? new LusorClient({ apiKey, maxRetries: 0, timeoutInSeconds: 20 }) : null;
}

export function isConfirmedStartRejection(error: unknown): boolean {
  if (!(error instanceof LusorError) || typeof error.statusCode !== "number") return false;
  return error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 408;
}

export function createAbortError(): Error {
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function redactText(text: string, secret = workspaceKey()): string {
  return secret ? text.replaceAll(secret, "[redacted]") : text;
}

export function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value || /[\r\n\t\s]/.test(value)) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function requestError(error: unknown, fallback: string): string {
  if (!(error instanceof LusorError)) return fallback;
  switch (error.statusCode) {
    case 400:
    case 422:
      return "Check your task and refresh the list of phones in this workspace.";
    case 401:
    case 403:
      return "Check your workspace key and access in extension settings.";
    case 402:
      return "Check your workspace credits and plan in Lusor.";
    case 404:
      return "Not found in this workspace. Check your key and Lusor history.";
    case 409:
      return "Check that the phone is online and not paused in Lusor.";
    case 429:
      return "Lusor is busy. Try again in a moment.";
    default:
      return fallback;
  }
}

export function isTaskId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,128}$/.test(value);
}

export type NormalizedSessionStatus = "active" | "awaiting_human" | "completed" | "failed" | "cancelled";

export function normalizeSessionStatus(raw: string | undefined | null): NormalizedSessionStatus | undefined {
  switch (raw) {
    case "queued":
    case "running":
    case "executing":
    case "processing":
      return "active";
    case "awaiting_human":
      return "awaiting_human";
    case "complete":
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "cancelled":
      return "cancelled";
    default:
      return undefined;
  }
}

export function formatRelativeTime(iso: string | undefined | null, nowMs = Date.now()): string | undefined {
  if (!iso) return undefined;
  const timeMs = Date.parse(iso);
  if (Number.isNaN(timeMs)) return undefined;
  const diffSec = Math.max(0, Math.floor((nowMs - timeMs) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timeMs).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export type Phone = Pick<ListedDevice, "id" | "platform"> & { name: string; suffix: string };

export function availablePhones(devices: ListedDevice[]): Phone[] {
  const phones = devices.filter((device) => device.connected && !device.paused && device.id.trim());
  return phones.map(({ id, name, platform }) => {
    let length = 6;
    while (length < id.length && phones.some((other) => other.id !== id && other.id.endsWith(id.slice(-length)))) {
      length++;
    }
    return { id, name: name?.trim() || platform || "Phone", platform, suffix: id.slice(-length) };
  });
}
