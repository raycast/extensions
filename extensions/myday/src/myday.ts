import { getApplications, getPreferenceValues, environment } from "@raycast/api";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { demoCalls } from "./demo";

// MyDay answers the same local MCP server Claude uses: the app's own binary with --mcp, over stdin and stdout.
// Nothing here goes online. The app builds the day and scrubs names, emails and paths before answering.

export const BUNDLE_ID = "com.pedanticdesign.myday";
const CLIENT = "myday-raycast";
// a widget run fails after 30 s, so MyDay gets 20
const TIMEOUT_MS = 20_000;

export class MyDayError extends Error {
  constructor(
    public kind: "missing" | "failed",
    message: string,
  ) {
    super(message);
  }
}

export type Category = { id: string; name: string; color: string; kind: "exclusive" | "overlay" };
export type Total = { category: string; minutes: number; overlay?: boolean };
export type Card = {
  kind: string;
  name: string;
  category: string;
  project: string | null;
  start: number;
  end: number;
  minutes: number;
};
export type Day = {
  date: string;
  totals: Total[];
  projects: { project: string; time: string }[];
  cards: Card[];
  unsure_blocks: number;
  settling?: boolean;
};
export type WeekDay = { date: string; totals: Total[] };

export type Call = { name: string; arguments?: Record<string, unknown> };

/** The MyDay app, from the preference, or found by its bundle id. */
export async function findApp(): Promise<string> {
  const pref = getPreferenceValues<{ app?: { path: string } }>().app;
  if (pref?.path && existsSync(pref.path)) return pref.path;
  const apps = await getApplications();
  const found = apps.find((a) => a.bundleId === BUNDLE_ID);
  if (found) return found.path;
  for (const p of ["/Applications/MyDay.app", "/Applications/Myday.app", join(homedir(), "Applications/MyDay.app")]) {
    if (existsSync(p)) return p;
  }
  throw new MyDayError("missing", "MyDay isn't on this Mac");
}

function binary(app: string): string {
  const dir = join(app, "Contents/MacOS");
  const names = existsSync(dir) ? readdirSync(dir) : [];
  const name = names.find((n) => n.toLowerCase() === "myday") ?? names[0];
  if (!name) throw new MyDayError("missing", "MyDay isn't on this Mac");
  return join(dir, name);
}

/** The order MyDay shows categories in everywhere: Work and Play first, then Move and People, Unsorted, Sleep. */
export const ORDER = ["work", "play", "move", "people", "unsorted", "sleep"];

/** "5h 40m" back to minutes. */
export function minutesOf(time: string): number {
  const h = /(\d+)h/.exec(time)?.[1];
  const m = /(\d+)m/.exec(time)?.[1];
  return Number(h ?? 0) * 60 + Number(m ?? 0);
}

/** In development, ~/.myday-raycast-date (YYYY-MM-DD) shows that day instead of today, for screenshots. */
export function dayArgs(): Record<string, string> {
  if (!environment.isDevelopment) return {};
  const f = join(homedir(), ".myday-raycast-date");
  if (!existsSync(f)) return {};
  const date = readFileSync(f, "utf8").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date } : {};
}

/** In development, a file at ~/.myday-raycast-demo swaps in a made-up day, for store screenshots. */
function demo(): boolean {
  return environment.isDevelopment && existsSync(join(homedir(), ".myday-raycast-demo"));
}

/** Runs the calls in one MyDay process and returns each answer, parsed. */
export async function ask(calls: Call[]): Promise<unknown[]> {
  if (demo()) return demoCalls(calls);
  const exe = binary(await findApp());
  return new Promise((resolve, reject) => {
    const child = spawn(exe, ["--mcp"], { stdio: ["pipe", "pipe", "ignore"] });
    const answers = new Map<number, unknown>();
    let buf = "";
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.kill();
      if (err) reject(err);
      else resolve(calls.map((_, i) => answers.get(i + 1)));
    };
    const timer = setTimeout(() => finish(new MyDayError("failed", "MyDay took too long to answer")), TIMEOUT_MS);
    child.on("error", (e) => finish(new MyDayError("failed", e.message)));
    child.stdout.on("data", (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (typeof msg.id !== "number" || msg.id < 1) continue;
          const r = msg.result;
          if (msg.error || r?.isError) {
            return finish(new MyDayError("failed", r?.content?.[0]?.text ?? msg.error?.message ?? "MyDay said no"));
          }
          answers.set(msg.id, JSON.parse(r?.content?.[0]?.text ?? "null"));
          if (answers.size === calls.length) finish();
        } catch {
          // not one of ours
        }
      }
    });
    child.on("close", () =>
      finish(answers.size === calls.length ? undefined : new MyDayError("failed", "MyDay stopped")),
    );
    const send = (m: object) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
    send({
      id: 0,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: CLIENT, version: "1.0.0" } },
    });
    send({ method: "notifications/initialized" });
    calls.forEach((c, i) =>
      send({ id: i + 1, method: "tools/call", params: { name: c.name, arguments: c.arguments ?? {} } }),
    );
    child.stdin.end();
  });
}

const FALLBACK: Record<string, Category> = {
  away: { id: "away", name: "Away", color: "#8e95a3", kind: "exclusive" },
};

export function categoryMap(list: Category[] | undefined): (id: string) => Category {
  const m = new Map((list ?? []).map((c) => [c.id, c]));
  return (id) =>
    m.get(id) ?? FALLBACK[id] ?? { id, name: id[0]?.toUpperCase() + id.slice(1), color: "#9a9ca0", kind: "exclusive" };
}

/** "5h 40m", "35m", "0m". */
export function hm(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** Local YYYY-MM-DD, never UTC. */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseYmd(s: string, hour = 0): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, hour);
}

export function emptyState(error: unknown): { title: string; subtitle?: string } | undefined {
  if (!error) return undefined;
  if (error instanceof MyDayError && error.kind === "missing") {
    return { title: "MyDay isn't on this Mac", subtitle: "Get it free at trymyday.com" };
  }
  return { title: "Couldn't read MyDay", subtitle: error instanceof Error ? error.message : undefined };
}
