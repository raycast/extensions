// Pure helpers (no @raycast/api import): formatting, earnings, project index, duration parsing.
import type { Customer, DisplayContext, Project, Timesheet, TimesheetEntry } from "../api/types";

export const UNASSIGNED = "unassigned";

// Project colors, same as the app (TimesheetMe/src/utils/projectColors.ts): the color the user picked, else an
// automatic one derived from the project id, so a project has the same color in Raycast and in the app.
const PROJECT_PALETTE = ["#3B6FD4", "#2A8DA3", "#B84A7A", "#8A5BB8", "#5B6BB0", "#1F5F8B", "#7A6A58", "#6B7280"];
const UNASSIGNED_COLOR = "#A9A8A3";
const HEX = /^#[0-9a-f]{6}$/i;

export function projectColor(projectId: string | null | undefined, picked?: string | null): string {
  if (!projectId || ["", UNASSIGNED, "unknown"].includes(String(projectId).toLowerCase())) return UNASSIGNED_COLOR;
  if (picked && HEX.test(picked)) return picked;
  let h = 0;
  for (let i = 0; i < projectId.length; i++) h = (h * 31 + projectId.charCodeAt(i)) >>> 0;
  return PROJECT_PALETTE[h % PROJECT_PALETTE.length];
}

/** Local calendar day as YYYY-MM-DD (the backend keys days in local time) */
export function localDay(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Monday..Sunday of the week containing `date` (local days) */
export function weekRange(date: Date = new Date()): { start: string; end: string } {
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { start: localDay(monday), end: localDay(sunday) };
}

/** Same format as the app (formatHM): 3:20 */
export function formatMinutes(minutes: number | null | undefined): string {
  const total = Math.round(Number(minutes) || 0);
  const sign = total < 0 ? "-" : "";
  const abs = Math.abs(total);
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

export function formatMoney(amount: number, currency: string, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${Math.round(amount)} ${currency}`;
  }
}

/** "09:05" from an ISO datetime or an "HH:MM[:SS]" string */
export function formatClock(value: string | null | undefined): string | null {
  if (!value) return null;
  const hhmm = /^(\d{1,2}):(\d{2})/.exec(value);
  if (hhmm) return `${hhmm[1].padStart(2, "0")}:${hhmm[2]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export const isUnassigned = (entry: Pick<TimesheetEntry, "project" | "project_name">) =>
  (entry.project || "").toLowerCase() === UNASSIGNED || (entry.project_name || "").toLowerCase() === UNASSIGNED;

/** Same rule as the app's tray: project hourly_rate when set (0 included), else the default rate; unassigned = 0 */
export function earnings(entries: TimesheetEntry[], projects: Project[], context: DisplayContext | undefined): number {
  const defaultRate = context?.default_hourly_rate ?? 0;
  return entries.reduce((total, entry) => {
    if (entry.status === "REJECTED" || isUnassigned(entry)) return total;
    // Exact id first; the name only when no project has that id (two projects can share a name)
    const name = entry.project_name?.toLowerCase();
    const project =
      projects.find((p) => p.id === entry.project) ??
      (name ? projects.find((p) => p.name.toLowerCase() === name) : undefined);
    const rate = project && typeof project.hourly_rate === "number" ? project.hourly_rate : defaultRate;
    return total + ((entry.duration_minutes || 0) / 60) * rate;
  }, 0);
}

export interface ProjectRow extends Project {
  customer: Customer | null;
}

/** Projects with their customer (customers list their project ids), unassigned removed, sorted by customer then name */
export function indexProjects(projects: Project[], customers: Customer[]): ProjectRow[] {
  const byProject = new Map<string, Customer>();
  for (const customer of customers) for (const id of customer.projects || []) byProject.set(id, customer);
  return projects
    .filter((p) => p.id !== UNASSIGNED)
    .map((p) => ({ ...p, customer: byProject.get(p.id) ?? null }))
    .sort((a, b) => (a.customer?.name || "~").localeCompare(b.customer?.name || "~") || a.name.localeCompare(b.name));
}

/** Minutes per project id over a set of timesheets (rejected entries left out) */
/** Minutes per project id. A plain object, not a Map: useCachedPromise stores results as JSON (a Map came back as {}). */
export function minutesByProject(timesheets: (Timesheet | null)[]): Record<string, number> {
  const minutes: Record<string, number> = {};
  for (const sheet of timesheets) {
    for (const entry of sheet?.entries || []) {
      if (!entry.project || entry.status === "REJECTED") continue;
      minutes[entry.project] = (minutes[entry.project] || 0) + (entry.duration_minutes || 0);
    }
  }
  return minutes;
}

/**
 * "1h30", "1h 30m", "1:30", "90m", "90", "1.5h", "1,5" -> minutes. A bare number up to 12 is read as hours
 * ("2" = 2 h), above as minutes ("45" = 45 min). Null when not understood or not in (0, 24 h].
 */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase().replace(",", ".").replace(/\s+/g, "");
  if (!text) return null;
  let minutes: number | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,2}):(\d{2})$/.exec(text))) minutes = Number(m[1]) * 60 + Number(m[2]);
  else if ((m = /^(\d+(?:\.\d+)?)h(?:(\d{1,2})(?:m|min)?)?$/.exec(text)))
    minutes = Number(m[1]) * 60 + Number(m[2] || 0);
  else if ((m = /^(\d+)(?:m|min|mn)$/.exec(text))) minutes = Number(m[1]);
  else if ((m = /^(\d+(?:\.\d+)?)$/.exec(text))) {
    const n = Number(m[1]);
    minutes = n <= 12 ? n * 60 : n;
  }
  if (minutes === null || !Number.isFinite(minutes)) return null;
  minutes = Math.round(minutes);
  return minutes > 0 && minutes <= 24 * 60 ? minutes : null;
}

/** Minutes from now until "HH:MM" today; null when that time is already past */
export function minutesUntil(hhmm: string | null | undefined, now: Date = new Date()): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  if (!m) return null;
  const end = new Date(now);
  end.setHours(Number(m[1]), Number(m[2]), 0, 0);
  const minutes = Math.round((end.getTime() - now.getTime()) / 60000);
  return minutes > 0 ? minutes : null;
}

/** Simple fuzzy match used by argument shortcuts ("focus acme"): every word of the query in the haystack */
export function matches(query: string, ...haystack: (string | null | undefined)[]): boolean {
  const hay = haystack.filter(Boolean).join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}
