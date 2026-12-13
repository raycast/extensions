import { getPreferenceValues } from "@raycast/api";

let hour12: boolean | undefined;

/** Whether to write times on a 12-hour clock: the setting, or the system's own clock. */
export function uses12Hour(): boolean {
  if (hour12 !== undefined) return hour12;
  const { timeFormat } = getPreferenceValues<Preferences>();
  if (timeFormat === "12") hour12 = true;
  else if (timeFormat === "24") hour12 = false;
  else hour12 = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 ?? false;
  return hour12;
}

/** The time as written in the ISO string, which is the place's own clock: "14:32" or "2:32 PM". */
export function clock(iso: string): string {
  const [h, m] = iso.slice(11, 16).split(":").map(Number);
  const mm = String(m).padStart(2, "0");
  if (!uses12Hour()) return `${String(h).padStart(2, "0")}:${mm}`;
  return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
}

/** "2h 5m", "2h", "5m", "under 1m" */
export function countdown(ms: number): string {
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "under 1m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "1h 12m" as a sentence part: "in 1h 12m" */
export const inTime = (ms: number) => `in ${countdown(ms)}`;

/** "Thu 11 Dec" for a YYYY-MM-DD key. */
export function shortDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** "Thursday, December 11" */
export function longDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}
