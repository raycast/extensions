// Runs the bb CLI. It is a Node script (`#!/usr/bin/env node`), and Raycast
// gives extensions no PATH to find `node` on, so it is run with an explicit Node.
import { execFile, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import type { BbProject, BbThread } from "./threads";

export const BB_BUNDLE_ID = "dev.bb.desktop";
const CLI_INSIDE_APP = "Contents/Resources/app.asar.unpacked/node_modules/bb-app/host-daemon/dist/bb";
export const DEFAULT_BB_PATH = `/Applications/bb.app/${CLI_INSIDE_APP}`;

let foundCli: string | undefined;

/** Where Spotlight says bb.app is, or undefined. */
function findMovedCli(): string | undefined {
  try {
    const apps = execFileSync("/usr/bin/mdfind", [`kMDItemCFBundleIdentifier == "${BB_BUNDLE_ID}"`], {
      encoding: "utf8",
      timeout: 3000,
    });
    const app = apps.split("\n").find((p) => p.endsWith(".app") && existsSync(path.join(p, CLI_INSIDE_APP)));
    return app ? path.join(app, CLI_INSIDE_APP) : undefined;
  } catch {
    return undefined; // Spotlight unavailable or still indexing
  }
}

/** The bb CLI to run: the one set in preferences, else the one inside bb.app wherever it is installed. */
function cliPath(bbPath: string): string {
  if (bbPath.trim()) return bbPath.trim();
  if (existsSync(DEFAULT_BB_PATH)) return DEFAULT_BB_PATH;
  // bb.app was moved out of /Applications: ask Spotlight where it is. Only a
  // found path is remembered, so a failed lookup is tried again next time.
  if (!foundCli || !existsSync(foundCli)) foundCli = findMovedCli();
  return foundCli ?? DEFAULT_BB_PATH;
}

const NODE_CANDIDATES = ["/opt/homebrew/bin/node", "/usr/local/bin/node"];

function nodeBinary(): string {
  // Raycast runs extensions in its own Node; prefer it so nothing else must be installed.
  if (/node/i.test(path.basename(process.execPath))) return process.execPath;
  const found = NODE_CANDIDATES.find((p) => existsSync(p));
  if (found) return found;
  return process.execPath;
}

export class BbError extends Error {}

function runBb<T>(bbPath: string, args: string[], timeoutMs = 10000): Promise<T> {
  const cli = cliPath(bbPath);
  if (!existsSync(cli)) {
    return Promise.reject(new BbError(`bb CLI not found at ${cli}. Set bb CLI Path in the extension's settings.`));
  }
  return new Promise((resolve, reject) => {
    execFile(
      nodeBinary(),
      [cli, ...args, "--json"],
      {
        timeout: timeoutMs,
        maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, NO_COLOR: "1", PATH: `${path.dirname(nodeBinary())}:/usr/bin:/bin` },
      },
      (err, stdout, stderr) => {
        // With --json, bb prints a JSON value on stdout even when it fails.
        let parsed: unknown;
        try {
          parsed = JSON.parse(stdout);
        } catch {
          const why = err?.killed ? "bb took too long to answer" : (stderr || err?.message || "no output").trim();
          return reject(new BbError(why.split("\n")[0]));
        }
        const envelope = parsed as { ok?: boolean; error?: { message?: string; code?: string } };
        if (err || envelope?.ok === false) {
          const msg = envelope?.error?.message || stderr.trim() || "bb failed";
          const down =
            envelope?.error?.code === "server_unreachable" || /Cannot connect to BB server|ECONNREFUSED/.test(msg);
          return reject(new BbError(down ? "bb isn't running. Open bb and this fills in." : msg.split("\n")[0]));
        }
        resolve(parsed as T);
      },
    );
  });
}

export async function loadThreads(
  bbPath: string,
): Promise<{ threads: BbThread[]; projects: BbProject[]; truncated: boolean }> {
  const [{ threads, truncated }, projects] = await Promise.all([
    allThreads(bbPath),
    // Without --include-personal, threads in the Personal project would have no project name.
    runBb<BbProject[]>(bbPath, ["project", "list", "--include-personal"]),
  ]);
  return { threads, projects, truncated };
}

const PAGE = 200; // bb's largest page
const MAX_PAGES = 10;
// Raycast stops a widget run after 30 seconds, so all pages together get 20.
const LOAD_DEADLINE_MS = 20_000;

/** `bb thread list` returns one page at a time, so keep reading until a short page. */
/** The most threads read, after which `truncated` is set. */
export const MAX_THREADS = PAGE * MAX_PAGES;

async function allThreads(bbPath: string): Promise<{ threads: BbThread[]; truncated: boolean }> {
  const threads: BbThread[] = [];
  const deadline = Date.now() + LOAD_DEADLINE_MS;
  for (let page = 0; page < MAX_PAGES; page++) {
    const left = deadline - Date.now();
    if (left <= 0) throw new BbError("bb took too long to answer");
    const batch = await runBb<BbThread[]>(
      bbPath,
      ["thread", "list", "--limit", String(PAGE), "--offset", String(page * PAGE)],
      Math.min(10_000, left),
    );
    threads.push(...batch);
    if (batch.length < PAGE) return { threads, truncated: false };
  }
  // Every page was full: check there really is a thread past the last one.
  // If that check fails, keep the threads already loaded and assume there are more.
  const left = deadline - Date.now();
  if (left <= 0) return { threads, truncated: true };
  try {
    const more = await runBb<BbThread[]>(
      bbPath,
      ["thread", "list", "--limit", "1", "--offset", String(MAX_PAGES * PAGE)],
      Math.min(10_000, left),
    );
    return { threads, truncated: more.length > 0 };
  } catch {
    return { threads, truncated: true };
  }
}

/** Shows the thread in every open bb window. Returns how many windows got it. */
export async function openThread(bbPath: string, threadId: string, timeoutMs?: number): Promise<number> {
  const out = await runBb<{ delivered?: number }>(bbPath, ["thread", "open", threadId], timeoutMs);
  return out.delivered ?? 0;
}

/** Opens (or brings forward) the bb app wherever it is installed. */
export function openBbApp(): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/open", ["-b", BB_BUNDLE_ID], { timeout: 5000 }, (err) =>
      err ? reject(new BbError("Couldn't open bb. Is it installed?")) : resolve(),
    );
  });
}
