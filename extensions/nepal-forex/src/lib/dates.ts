import { nepalDate } from "./http";

export interface PublishedInfo {
  /** `YYYY-MM-DD` the rates apply to. */
  day: string;
  /** e.g. `Fri, 11 Dec 2026 · 10:00 AM` or `Sun, 13 Dec 2026`. */
  label: string;
  /** Whole days between the rate date and today in Nepal; 0 means today's rates. */
  ageDays: number;
}

const LABEL = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function toDay(raw: string): string | undefined {
  const iso = raw.match(/\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  // Formats like "Dec 11, 2026 10:00 AM" parse in local time, so local components equal the written ones.
  const parsed = new Date(raw.replace(/\s+[AP]M$/i, "").replace(/\s+\d{1,2}:\d{2}$/, ""));
  if (Number.isNaN(parsed.getTime())) return undefined;
  const m = String(parsed.getMonth() + 1).padStart(2, "0");
  const d = String(parsed.getDate()).padStart(2, "0");
  return `${parsed.getFullYear()}-${m}-${d}`;
}

/** Normalizes a source's publication string into a readable label and an age relative to today in Nepal. */
export function describePublished(raw: string): PublishedInfo {
  const day = toDay(raw);
  if (!day) return { day: raw, label: raw, ageDays: 0 };

  const time = raw.match(/\d{1,2}:\d{2}\s*[AP]M/i)?.[0].toUpperCase();
  const date = new Date(`${day}T00:00:00Z`);
  const today = new Date(`${nepalDate()}T00:00:00Z`);
  const ageDays = Math.max(0, Math.round((today.getTime() - date.getTime()) / 86_400_000));

  return { day, label: time ? `${LABEL.format(date)} · ${time}` : LABEL.format(date), ageDays };
}

/** `today`, `yesterday`, `3 days old`. */
export function describeAge(ageDays: number): string {
  if (ageDays === 0) return "today";
  if (ageDays === 1) return "yesterday";
  return `${ageDays} days old`;
}

/** `Rates of Fri, 11 Dec 2026 · 10:00 AM (yesterday)`: which day the rates are from, for tooltips. */
export function ratesOfLabel(published: PublishedInfo | undefined): string | undefined {
  if (!published) return undefined;
  return `Rates of ${published.label}${published.ageDays > 0 ? ` (${describeAge(published.ageDays)})` : ""}`;
}
