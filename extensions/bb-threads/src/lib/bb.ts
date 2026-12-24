// Runs the bb CLI. It is a Node script (`#!/usr/bin/env node`), and Raycast
// gives extensions no PATH to find `node` on, so it is run with an explicit Node.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { SAMPLE_PROJECTS, sampleThreads } from "./sample";
import type { BbProject, BbThread } from "./threads";

export const DEFAULT_BB_PATH =
  "/Applications/bb.app/Contents/Resources/app.asar.unpacked/node_modules/bb-app/host-daemon/dist/bb";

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
  const cli = bbPath.trim() || DEFAULT_BB_PATH;
  if (!existsSync(cli)) {
    return Promise.reject(new BbError(`bb CLI not found at ${cli}`));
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
  sample = false,
): Promise<{ threads: BbThread[]; projects: BbProject[] }> {
  if (sample) return { threads: sampleThreads(), projects: SAMPLE_PROJECTS };
  const [threads, projects] = await Promise.all([
    runBb<BbThread[]>(bbPath, ["thread", "list"]),
    runBb<BbProject[]>(bbPath, ["project", "list"]),
  ]);
  return { threads, projects };
}

/** Shows the thread in every open bb window. Returns how many windows got it. */
export async function openThread(bbPath: string, threadId: string): Promise<number> {
  const out = await runBb<{ delivered?: number }>(bbPath, ["thread", "open", threadId]);
  return out.delivered ?? 0;
}
