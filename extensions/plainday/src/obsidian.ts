import { execFile } from "child_process";
import { existsSync } from "fs";
import { promisify } from "util";
import { getPreferenceValues } from "@raycast/api";
import { LOG_SCRIPT } from "./log-script";
import { PERIODIC_SCRIPT } from "./periodic-script";
import { vaultNameOf } from "./vault-folder.ts";
import { VAULT_STATE, VaultState, vaultStateIn, waitForVault } from "./vault-state";

const execFileAsync = promisify(execFile);

/**
 * Talks to the vault through the Obsidian CLI's `eval`, so the vault's own classes (Plainday's, see
 * SYSTEM in log-script.ts) do the work (EventLog's logs, JumpToDate's period notes) rather than a copy of it here.
 * Nothing is written by this file directly.
 */

const CLI_CANDIDATES = [
  "/usr/local/bin/obsidian",
  "/opt/homebrew/bin/obsidian",
  "/Applications/Obsidian.app/Contents/MacOS/obsidian-cli",
];

function cliPath(): string {
  const found = CLI_CANDIDATES.find((p) => existsSync(p));
  if (!found)
    throw new Error("Obsidian CLI not found. Turn it on in Obsidian › Settings › General › Command line interface.");
  return found;
}

const vaultSetting = () => getPreferenceValues<Preferences>().vault;

function vaultName(): string {
  return vaultNameOf(vaultSetting());
}

/** Whether the Vault setting holds a folder. Without one, nothing offers an Obsidian action. */
export const vaultIsSet = (): boolean => !!vaultSetting();

/**
 * Runs `script` (an async function body receiving `args`) inside Obsidian and returns its result.
 * The code travels base64-encoded: the CLI rewrites \n and \t in argument values, which would
 * break any string or regex in the script. `waitMs` is how long Obsidian gets to
 * open, and `totalMs` how long all of it may take.
 */
async function runInObsidian<T>(script: string, args: unknown, waitMs = 30000, totalMs = waitMs + 20000): Promise<T> {
  const deadline = Date.now() + totalMs;
  await ensureObsidianReady(waitMs);
  const program = `(async (args) => {\n${script}\n})(${JSON.stringify(args)}).then((r) => JSON.stringify(r))`;
  const b64 = Buffer.from(program, "utf8").toString("base64");
  const code = `eval(new TextDecoder().decode(Uint8Array.from(atob("${b64}"), (c) => c.charCodeAt(0))))`;
  const { stdout } = await execFileAsync(cliPath(), [`vault=${vaultName()}`, "eval", `code=${code}`], {
    timeout: Math.min(20000, Math.max(1000, deadline - Date.now())),
  }).catch((e) => {
    // Stopped by the timeout. Obsidian carries on with the script, so the note may be there already.
    if (e.killed) throw new Error("Obsidian is taking a while. Check for the note there before trying again.");
    throw e;
  });
  const out = stdout.trim().replace(/^=>\s*/, "");
  if (/^Error\b/i.test(out) || !out) throw new Error(out || "Obsidian returned nothing");
  let parsed: T | { error: string };
  try {
    parsed = JSON.parse(out);
  } catch {
    throw new Error(out);
  }
  if (parsed && typeof parsed === "object" && "error" in parsed) throw new Error(String(parsed.error));
  return parsed as T;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function isObsidianRunning(): Promise<boolean> {
  try {
    await execFileAsync("pgrep", ["-x", "Obsidian"]);
    return true;
  } catch {
    return false;
  }
}

/** One quick eval: can the vault run the scripts yet? A call that fails is a vault that's still loading */
async function vaultState(timeout = 5000): Promise<VaultState> {
  try {
    const { stdout } = await execFileAsync(cliPath(), [`vault=${vaultName()}`, "eval", `code=${VAULT_STATE}`], {
      timeout,
    });
    return vaultStateIn(stdout);
  } catch {
    return "loading";
  }
}

/**
 * The CLI only works while Obsidian is running with the vault open. If it isn't, open the vault with
 * an obsidian:// URL (which launches the app), then wait until the vault's plugins have loaded
 * (VAULT_STATE), not just the app.
 */
async function ensureObsidianReady(waitMs: number): Promise<void> {
  const vault = vaultName(); // before anything opens: throws when the Vault setting has no vault
  await waitForVault(vault, waitMs, {
    running: isObsidianRunning,
    state: vaultState,
    open: () => execFileAsync("open", [`obsidian://open?vault=${encodeURIComponent(vault)}`]),
    sleep,
    now: Date.now,
  });
}

async function activateObsidian(): Promise<void> {
  await execFileAsync("open", ["-a", "Obsidian"]).catch(() => undefined);
}

/* ------------------------------------------------------------------ *
 * Log notes
 * ------------------------------------------------------------------ */

export interface LogResult {
  status: "opened" | "created";
  name: string;
  path: string;
  linked?: boolean;
  dailyNote?: boolean;
}

export async function openLogNote(
  e: { title: string; start: string; allDay: boolean },
  date: string,
  waitMs?: number,
  totalMs?: number,
): Promise<LogResult> {
  const args = { date, title: e.title, start: e.start, allDay: e.allDay };
  const result = await runInObsidian<LogResult>(LOG_SCRIPT, args, waitMs, totalMs);
  await activateObsidian();
  return result;
}

/* ------------------------------------------------------------------ *
 * Daily, weekly, monthly notes
 * ------------------------------------------------------------------ */

export type PeriodicKind = "daily" | "weekly" | "monthly";

export async function openPeriodicNote(kind: PeriodicKind, date: string) {
  const result = await runInObsidian<{ status: "opened" | "created"; name: string }>(PERIODIC_SCRIPT, { date, kind });
  await activateObsidian();
  return result;
}
