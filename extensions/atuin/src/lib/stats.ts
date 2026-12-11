// Statistics over Atuin history. Pure functions, tested with `node --test`.
import type { HistoryEntry } from "./atuin.ts";

/**
 * Commands whose first argument is what tells runs apart, so `git status` and
 * `git push` count separately. Mirrors Atuin's own `common_subcommands`.
 */
const SUBCOMMAND_TOOLS = new Set([
  "apt",
  "brew",
  "bun",
  "cargo",
  "composer",
  "deno",
  "dnf",
  "docker",
  "gh",
  "git",
  "go",
  "ip",
  "jj",
  "kubectl",
  "nix",
  "nmcli",
  "npm",
  "npx",
  "pecl",
  "pip",
  "pnpm",
  "podman",
  "port",
  "systemctl",
  "tmux",
  "uv",
  "yarn",
]);

/** Words that only change how a command runs, skipped when naming it. */
const PREFIXES = new Set(["sudo", "doas", "time", "nohup", "command", "builtin", "exec", "noglob"]);

/** The name a command is counted under, e.g. "git push" for `sudo git push -f origin main`. */
export function commandName(command: string): string {
  const words = command.trim().split(/\s+/);
  let index = 0;
  while (index < words.length - 1 && (PREFIXES.has(words[index]) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[index]))) {
    index++;
  }
  const tool = words[index] ?? "";
  const next = words[index + 1];
  if (SUBCOMMAND_TOOLS.has(tool) && next && !next.startsWith("-")) return `${tool} ${next}`;
  return tool;
}

export type Period = "day" | "week" | "month" | "year" | "all";

export function periodStart(period: Period, now = new Date()): Date | null {
  const day = 24 * 60 * 60 * 1000;
  switch (period) {
    case "day":
      return new Date(now.getTime() - day);
    case "week":
      return new Date(now.getTime() - 7 * day);
    case "month":
      return new Date(now.getTime() - 30 * day);
    case "year":
      return new Date(now.getTime() - 365 * day);
    case "all":
      return null;
  }
}

export interface Count {
  name: string;
  count: number;
}

export interface Stats {
  total: number;
  unique: number;
  /** Runs with a known exit status. */
  withExit: number;
  failed: number;
  topCommands: Count[];
  topFailing: Count[];
  topFolders: Count[];
  busiestDay?: Count;
  busiestHour?: Count;
  first?: Date;
  last?: Date;
}

function top(counts: Map<string, number>, n: number): Count[] {
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, n);
}

function add(counts: Map<string, number>, key: string) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

/** Local calendar date as YYYY-MM-DD. */
function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Compute statistics over every run (entries must include duplicates). */
export function computeStats(entries: HistoryEntry[], since: Date | null, n = 10): Stats {
  const runs = since ? entries.filter((entry) => entry.time >= since) : entries;
  const commands = new Map<string, number>();
  const failing = new Map<string, number>();
  const folders = new Map<string, number>();
  const days = new Map<string, number>();
  const hours = new Map<string, number>();
  const unique = new Set<string>();
  let withExit = 0;
  let failed = 0;
  let first: Date | undefined;
  let last: Date | undefined;

  for (const entry of runs) {
    const name = commandName(entry.command);
    if (!name) continue;
    unique.add(entry.command);
    add(commands, name);
    if (entry.directory) add(folders, entry.directory);
    add(days, localDay(entry.time));
    add(hours, String(entry.time.getHours()));
    if (entry.exit !== null) {
      withExit++;
      if (entry.exit !== 0) {
        failed++;
        add(failing, name);
      }
    }
    if (!first || entry.time < first) first = entry.time;
    if (!last || entry.time > last) last = entry.time;
  }

  return {
    total: [...commands.values()].reduce((sum, count) => sum + count, 0),
    unique: unique.size,
    withExit,
    failed,
    topCommands: top(commands, n),
    topFailing: top(failing, 5),
    topFolders: top(folders, 5),
    busiestDay: top(days, 1)[0],
    busiestHour: top(hours, 1)[0],
    first,
    last,
  };
}

/**
 * A text bar for a count relative to the largest one, e.g. "███████". Only
 * filled blocks: light-shade padding renders as broken blocks in Raycast.
 */
export function bar(count: number, max: number, width = 12): string {
  const filled = max > 0 && count > 0 ? Math.max(1, Math.round((count / max) * width)) : 0;
  return "█".repeat(filled);
}
