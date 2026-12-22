import { environment } from "@raycast/api";
import { executeSQL } from "@raycast/utils";
import { existsSync, readFileSync, statSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { Counts } from "./keys";

/** Outside Raycast's own folders, so that a year of counts survives reinstalling the extension. */
export const DATA = join(homedir(), ".local/share/keywrapped");
export const DB = join(DATA, "counts.db");
export const LOG = join(DATA, "counter.log");
export const REPORTS = join(DATA, "reports");
export const LABEL = "local.keywrapped.counter";
export const PLIST = join(homedir(), "Library/LaunchAgents", `${LABEL}.plist`);

/** Made by `npm run demo`, so that store screenshots never show anyone's real typing. */
const DEMO = join(DATA, "demo.db");
export const isDemo = () => environment.isDevelopment && existsSync(DEMO);

export type Period = "today" | "week" | "month" | "year" | "all";
export const PERIODS: { id: Period; title: string; when: string }[] = [
  { id: "today", title: "Today", when: "today" },
  { id: "week", title: "Last 7 Days", when: "in the last 7 days" },
  { id: "month", title: "This Month", when: "this month" },
  { id: "year", title: "This Year", when: "this year" },
  { id: "all", title: "All Time", when: "so far" },
];

const day = (d: Date) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");

export function since(p: Period, now = new Date()): string {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  switch (p) {
    case "today":
      return day(now);
    case "week":
      return day(new Date(y, m, d - 6));
    case "month":
      return day(new Date(y, m, 1));
    case "year":
      return day(new Date(y, 0, 1));
    case "all":
      return "0000-00-00";
  }
}

async function query<T>(sql: string): Promise<T[]> {
  const db = isDemo() ? DEMO : DB;
  if (!existsSync(db) || statSync(db).size === 0) return []; // nothing counted yet
  return executeSQL<T>(db, sql);
}

export interface Typed {
  counts: Counts;
  days: number;
}

export async function load(p: Period): Promise<Typed> {
  const from = since(p);
  const [keys, days] = await Promise.all([
    query<{ key: string; n: number }>(`SELECT key, SUM(n) AS n FROM keys WHERE day >= '${from}' GROUP BY key`),
    query<{ n: number }>(`SELECT COUNT(DISTINCT day) AS n FROM keys WHERE day >= '${from}'`),
  ]);
  return { counts: Object.fromEntries(keys.map((r) => [r.key, r.n])), days: days[0]?.n ?? 0 };
}

export interface Year {
  year: string;
  n: number;
  days: number;
}

export const loadYears = () =>
  query<Year>(
    "SELECT substr(day, 1, 4) AS year, SUM(n) AS n, COUNT(DISTINCT day) AS days FROM keys GROUP BY 1 ORDER BY 1 DESC",
  );

export type KeyRow = { day: string; key: string; n: number };
export type HourRow = { day: string; hour: number; n: number };

export function loadYear(year: string): Promise<[KeyRow[], HourRow[]]> {
  if (!/^\d{4}$/.test(year)) throw new Error(`Not a year: ${year}`);
  return Promise.all([
    query<KeyRow>(`SELECT day, key, n FROM keys WHERE day LIKE '${year}-%'`),
    query<HourRow>(`SELECT day, hour, n FROM hours WHERE day LIKE '${year}-%'`),
  ]);
}

export type Health = "ok" | "off" | "needs-permission" | "problem";

/** What the background counter last said about itself. */
export function health(): { state: Health; detail: string } {
  if (isDemo()) return { state: "ok", detail: "" };
  if (!existsSync(PLIST)) return { state: "off", detail: "" };
  const detail = existsSync(LOG) ? (readFileSync(LOG, "utf8").trim().split("\n").pop() ?? "") : "";
  if (detail.includes("waiting")) return { state: "needs-permission", detail };
  return { state: detail === "" || detail.includes("listening") ? "ok" : "problem", detail };
}
