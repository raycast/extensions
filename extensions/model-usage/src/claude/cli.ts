/**
 * Claude Code's own CLI, for homes whose sign-in it keeps in the macOS Keychain: `claude auth status` says who is
 * signed in and `claude -p "/usage"` reports the limits. The CLI reads its own sign-in, so no token reaches Model
 * Usage. `/usage` is a local command: it starts no model turn and costs nothing.
 */
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import {
  canonicalDir,
  type ClaudeOAuthAccount,
  deriveClaudeAccountLabel,
  isStockClaudeDir,
  readClaudeAccountIdentity,
} from "./credentials.ts";
import { planName, windowFrom } from "./fetcher.ts";
import type { ClaudeAccountIdentity, ClaudeError, ClaudeUsage } from "./types.ts";

const CLAUDE_PATHS = [
  path.join(os.homedir(), ".local", "bin", "claude"),
  "/opt/homebrew/bin/claude",
  "/usr/local/bin/claude",
];
const STATUS_TIMEOUT_MS = 5_000;
const USAGE_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;

const STATUS_ARGS = ["auth", "status"];
/** No hooks, plugins, MCP servers or saved session: only the report. */
const USAGE_ARGS = [
  ...["-p", "/usage", "--output-format", "json"],
  ...["--no-session-persistence", "--strict-mcp-config", "--setting-sources", ""],
];

export type ClaudeCliRun = { stdout: string; timedOut: boolean };
export type ClaudeCliRunner = (args: string[], configDir: string, timeoutMs: number) => Promise<ClaudeCliRun | null>;

type JsonObject = Record<string, unknown>;

function jsonObject(text: string): JsonObject | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function isExecutable(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * The environment `claude` needs to find one home's sign-in. Its Keychain lookup uses USER, which Raycast doesn't
 * pass to extensions; without it a signed-in CLI says it's signed out. It also names a home's Keychain item after
 * CLAUDE_CONFIG_DIR, so the stock home must run without that.
 */
export function claudeCliEnv(configDir: string, vars: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...vars, USER: vars.USER || os.userInfo().username };
  delete env.CLAUDE_CONFIG_DIR;
  return isStockClaudeDir(configDir) ? env : { ...env, CLAUDE_CONFIG_DIR: path.resolve(configDir) };
}

/** Runs `claude` for one config dir. Null when the CLI isn't installed. */
const runClaude: ClaudeCliRunner = async (args, configDir, timeoutMs) => {
  const binary = CLAUDE_PATHS.find(isExecutable);
  if (!binary) return null;

  return new Promise((resolve) => {
    const child = execFile(
      binary,
      args,
      { cwd: os.homedir(), env: claudeCliEnv(configDir), timeout: timeoutMs, maxBuffer: MAX_OUTPUT_BYTES },
      // A signed-out `auth status` exits 1 but still prints its JSON.
      (error, stdout) => resolve({ stdout, timedOut: error?.killed === true }),
    );
    child.stdin?.end();
  });
};

/** The account `claude auth status` reports for a config dir, or null when it isn't a Claude subscription sign-in. */
export async function readClaudeCliAccount(
  configDir: string,
  run: ClaudeCliRunner = runClaude,
): Promise<ClaudeOAuthAccount | null> {
  // Running the CLI in a missing home would create it.
  if (!fs.existsSync(configDir)) return null;
  const status = jsonObject((await run(STATUS_ARGS, configDir, STATUS_TIMEOUT_MS))?.stdout ?? "");
  if (status?.loggedIn !== true || status.authMethod !== "claude.ai") return null;

  const email = text(status.email) ?? null;
  const organizationUuid = text(status.orgId);
  // `.claude.json` adds the display name, but can be left over from an earlier account.
  const saved = readClaudeAccountIdentity(configDir);
  const identity: ClaudeAccountIdentity = {
    ...(saved && saved.email === email ? saved : { displayName: null }),
    ...(organizationUuid ? { organizationUuid } : {}),
    email,
    organizationName: text(status.orgName) ?? null,
  };
  const home = canonicalDir(configDir);
  // Not a secret: it only tells this sign-in apart from others.
  const marker = `cli:${home}`;
  return {
    id: marker,
    label: deriveClaudeAccountLabel(configDir, identity),
    token: marker,
    configDir: home,
    credentials: {
      accessToken: "",
      scopes: [],
      subscriptionType: text(status.subscriptionType),
      rateLimitTier: text(status.planTier),
      source: "cli",
    },
    scopeError: null,
    identity,
  };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_MS = 24 * 60 * 60 * 1000;

/** What a clock in `timeZone` shows at `at`, as if that reading were UTC. Throws on an unknown zone. */
function wallClock(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(at);
  const part = (type: string): number => Number(parts.find((entry) => entry.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
}

/**
 * "Dec 18 at 11pm (Asia/Seoul)" or "11:30pm (Asia/Seoul)" as ISO. The year, or the whole date, is left out of the
 * report, so it's the reading that falls nearest to now, or next. Null for any other wording.
 */
export function parseClaudeCliReset(value: string, now: number = Date.now()): string | null {
  const match = /^(?:([a-z]{3})[a-z]* (\d{1,2})(?:,? at|,) )?(\d{1,2})(?::(\d{2}))?\s*([ap])m \(([^)]+)\)$/i.exec(
    value.trim(),
  );
  if (!match) return null;
  const [, monthName, day, hourText, minuteText = "0", half, timeZone] = match;
  const hour = (Number(hourText) % 12) + (half.toLowerCase() === "p" ? 12 : 0);

  try {
    const localNow = wallClock(now, timeZone);
    const today = new Date(localNow);
    let local: number;
    if (monthName) {
      const month = MONTHS.indexOf(monthName.toLowerCase());
      if (month < 0) return null;
      const [nearest] = [-1, 0, 1]
        .map((offset) => Date.UTC(today.getUTCFullYear() + offset, month, Number(day), hour, Number(minuteText)))
        .sort((a, b) => Math.abs(a - localNow) - Math.abs(b - localNow));
      local = nearest;
    } else {
      local = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), hour, Number(minuteText));
      if (local < localNow) local += DAY_MS;
    }
    // Twice, so a daylight-saving change between now and the reset is counted.
    let at = local - (localNow - Math.floor(now / 60_000) * 60_000);
    for (let pass = 0; pass < 2; pass++) at += local - wallClock(at, timeZone);
    return new Date(at).toISOString();
  } catch {
    return null;
  }
}

type Windows = Pick<ClaudeUsage, "fiveHour" | "sevenDay" | "modelWindows">;

/** The limits in a `/usage` report. Null when it lists none, as when the CLI is signed out. */
export function parseClaudeCliUsage(report: string, now: number = Date.now()): Windows | null {
  const windows: Windows = { fiveHour: null, sevenDay: null, modelWindows: {} };
  let found = false;
  for (const line of report.split("\n")) {
    const match = /^Current (session|week)(?: \(([^)]+)\))?: (\d+(?:\.\d+)?)% used(?:.*?\bresets (.+))?$/.exec(
      line.trim(),
    );
    if (!match) continue;
    const [, period, scope, used, reset] = match;
    const window = windowFrom(Number(used), reset ? parseClaudeCliReset(reset, now) : null);
    if (period === "session") windows.fiveHour = window;
    else if (!scope || scope.toLowerCase() === "all models") windows.sevenDay = window;
    else windows.modelWindows[scope.toLowerCase()] = window;
    found = true;
  }
  return found ? windows : null;
}

const TIMED_OUT: ClaudeError = {
  type: "network_error",
  message: "Claude Code took too long to answer. Try again later.",
};
const UNREADABLE: ClaudeError = {
  type: "unknown",
  message: "Claude Code couldn't report usage. Run `claude` and enter /usage to see why.",
};

/** Usage for a sign-in found by `readClaudeCliAccount`. Extra usage and limit resets aren't in the CLI's report. */
export async function fetchClaudeCliUsage(
  account: ClaudeOAuthAccount,
  run: ClaudeCliRunner = runClaude,
): Promise<{ usage: ClaudeUsage | null; error: ClaudeError | null }> {
  const reply = await run(USAGE_ARGS, account.configDir, USAGE_TIMEOUT_MS);
  if (reply?.timedOut) return { usage: null, error: TIMED_OUT };

  const report = jsonObject(reply?.stdout ?? "");
  const windows =
    report?.local_command === "usage" && typeof report.result === "string" ? parseClaudeCliUsage(report.result) : null;
  if (!windows) return { usage: null, error: UNREADABLE };
  return {
    usage: { plan: planName(account.credentials), ...windows, extraUsage: null, identity: account.identity },
    error: null,
  };
}
