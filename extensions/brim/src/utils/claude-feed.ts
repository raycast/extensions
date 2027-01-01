import { chmod, copyFile, mkdir, readFile, stat, writeFile } from "fs/promises";
import { homedir } from "os";
import { dirname, join } from "path";
import type { AgentLimit, BrimAgent } from "./brim-agents";

/**
 * Claude Code hands its status line the session and weekly limits after each reply. This installs the
 * same script at the same path as Brim's Claude Code Live Feed, so either one recognises the other's
 * setup and both read one file.
 */
export const FEED_SCRIPT = `#!/bin/sh
umask 077
tmp="$HOME/.brim/.claude-feed.$$"
cat > "$tmp" || exit 0
if grep -q '"rate_limits"' "$tmp"; then mv -f "$tmp" "$HOME/.brim/claude-feed.json"; else rm -f "$tmp"; fi
`;

/** Claude Code only writes the file while it's in use, so an older reading may be out of date. */
const LIVE_MS = 10 * 60 * 1000;

const paths = (home: string, env = process.env) => {
  const script = join(home, ".brim", "claude-statusline.sh");
  const configDir = env.CLAUDE_CONFIG_DIR?.split(",")[0].trim() || join(home, ".claude");
  return {
    script,
    // Claude Code runs the command in a shell. Brim quotes it the same way, so each recognises the other's.
    command: /^[\w@%+=:,./-]+$/.test(script) ? script : `'${script.replace(/'/g, "'\\''")}'`,
    feed: join(home, ".brim", "claude-feed.json"),
    settings: join(configDir, "settings.json"),
  };
};

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

async function readSettings(path: string): Promise<Record<string, unknown>> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (isMissing(error)) return {};
    throw error;
  }
  const settings = JSON.parse(text);
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new Error("Claude Code's settings.json isn't a JSON object, so it was left alone.");
  }
  return settings;
}

export async function isFeedInstalled(home = homedir()): Promise<boolean> {
  const { command, settings } = paths(home);
  try {
    return ((await readSettings(settings)).statusLine as { command?: unknown } | undefined)?.command === command;
  } catch {
    return false;
  }
}

/** Points Claude Code's status line at the feed script, after backing up its settings. */
export async function installFeed(home = homedir()): Promise<void> {
  const { script, command, settings: settingsPath } = paths(home);
  const settings = await readSettings(settingsPath);
  const existing = settings.statusLine as { command?: unknown } | undefined;
  if (existing && existing.command !== command && existing.command !== script) {
    throw new Error("Claude Code already has a status line, so it was left alone. Remove it to use the feed.");
  }
  await mkdir(dirname(script), { recursive: true, mode: 0o700 });
  await writeFile(script, FEED_SCRIPT);
  await chmod(script, 0o700);
  await mkdir(dirname(settingsPath), { recursive: true });
  await copyFile(settingsPath, `${settingsPath}.brim-backup`).catch((error) => {
    if (!isMissing(error)) throw error;
  });
  settings.statusLine = { type: "command", command };
  await writeFile(settingsPath, JSON.stringify(settings, null, 2) + "\n");
}

const resetDate = (value: unknown): string | null => {
  if (typeof value === "number" && isFinite(value)) {
    return new Date(Math.abs(value) < 1e10 ? value * 1000 : value).toISOString();
  }
  return typeof value === "string" && !isNaN(Date.parse(value)) ? new Date(value).toISOString() : null;
};

export function parseFeed(text: string, modifiedMs: number, now = Date.now()): BrimAgent | null {
  let limits: Record<string, { used_percentage?: unknown; resets_at?: unknown }> | undefined;
  try {
    limits = JSON.parse(text)?.rate_limits;
  } catch {
    return null;
  }
  const rows: AgentLimit[] = [];
  for (const [key, label, windowHours] of [
    ["five_hour", "Session", 5],
    ["seven_day", "Weekly", 168],
  ] as const) {
    const window = limits?.[key];
    const used = window?.used_percentage;
    if (typeof used !== "number" || used < 0 || used > 100) continue;
    const resetsAt = resetDate(window?.resets_at);
    // A window that has reset since the reading says nothing about now.
    if (resetsAt && Date.parse(resetsAt) <= now) continue;
    rows.push({ key: label.toLowerCase(), label, utilization: used, value: null, resetsAt, windowHours });
  }
  if (rows.length === 0) return null;
  return { id: "claude-code", name: "Claude Code", plan: null, stale: now - modifiedMs > LIVE_MS, limits: rows };
}

export class FeedSetupNeeded extends Error {
  constructor() {
    super("Set up the Claude Code feed, or install Brim, to see limits.");
    this.name = "FeedSetupNeeded";
  }
}

/** The feed's latest Claude reading, for when Brim isn't installed. */
export async function readFeed(home = homedir()): Promise<BrimAgent> {
  if (!(await isFeedInstalled(home))) throw new FeedSetupNeeded();
  const { feed } = paths(home);
  const [text, info] = await Promise.all([readFile(feed, "utf8"), stat(feed)]).catch(() => [undefined, undefined]);
  const agent = text && info ? parseFeed(text, info.mtimeMs) : null;
  if (!agent) throw new Error("No limits yet. Send Claude Code a message in the terminal, then refresh.");
  return agent;
}
