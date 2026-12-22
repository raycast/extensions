import { Keyboard } from "@raycast/api";

type KeyBinding = { modifiers: Keyboard.KeyModifier[]; key: Keyboard.KeyEquivalent };

/** Maps cmd on macOS to ctrl on Windows for the same key binding. */
export function cmdShortcut(key: Keyboard.KeyEquivalent, modifiers: Keyboard.KeyModifier[] = []): Keyboard.Shortcut {
  return {
    macOS: { modifiers: ["cmd", ...modifiers], key },
    Windows: { modifiers: ["ctrl", ...modifiers], key },
  };
}

export function platformShortcut(macOS: KeyBinding, Windows: KeyBinding): Keyboard.Shortcut {
  return { macOS, Windows };
}

export const ORG_COLOR_PRESETS: { name: string; hex: string }[] = [
  { name: "Blue", hex: "#0000FF" },
  { name: "Red", hex: "#FF3B30" },
  { name: "Orange", hex: "#FF9500" },
  { name: "Yellow", hex: "#FFCC00" },
  { name: "Green", hex: "#34C759" },
  { name: "Teal", hex: "#30B0C7" },
  { name: "Purple", hex: "#AF52DE" },
  { name: "Pink", hex: "#FF2D55" },
];

export function formatDate(dateString?: string): string {
  if (!dateString) return "Never";
  const date = new Date(dateString);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return date.toLocaleDateString("en-US");
}

function csvCell(value: unknown): string {
  let str: string;
  if (value === null || value === undefined) {
    str = "";
  } else if (typeof value === "object") {
    const named = value as { Name?: unknown };
    str = typeof named.Name === "string" ? named.Name : JSON.stringify(value);
  } else {
    str = String(value);
  }

  if (/^\s*[=+\-@]/.test(str)) {
    str = `'${str}`;
  }

  if (str.includes('"') || str.includes(",") || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function recordsToCsv(records: Record<string, unknown>[]): string {
  const fields = Array.from(new Set(records.flatMap((r) => Object.keys(r)))).filter((f) => f !== "attributes");

  const rows = records.map((record) => fields.map((field) => csvCell(record[field])).join(","));

  return [fields.map(csvCell).join(","), ...rows].join("\n");
}

/** Compact relative time like "now", "5m", "3h", "2d", "Jan 4". */
export function formatRelativeTime(iso: string, now = Date.now(), suffix = " ago"): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const minutes = Math.floor((now - t) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m${suffix}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h${suffix}`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d${suffix}`;
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Thrown by {@link withTimeout}. Its message contains "ETIMEDOUT", so widgets treat it as a connection problem. */
export class TimeoutError extends Error {
  constructor(what: string) {
    super(`${what} timed out (ETIMEDOUT)`);
    this.name = "TimeoutError";
  }
}

/** Reject with a {@link TimeoutError} if `promise` hasn't settled within `ms`. Widgets use it to stay inside Raycast's 30-second limit. */
export function withTimeout<T>(promise: PromiseLike<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(what)), ms);
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}
