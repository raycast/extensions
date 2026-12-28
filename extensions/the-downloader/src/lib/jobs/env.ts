import path from "node:path";
import { environment } from "@raycast/api";
import { downloadsAtOnce } from "../limits.js";
import { refreshMenuBar } from "../menu-bar-refresh.js";
import { syncLibrary } from "../library-run.js";
import type { JobEnv } from "./client.js";
import { jobsRoot } from "./files.js";
import { settleFinishedJobs } from "./settle.js";

// The commands' paths for background jobs. Kept apart from client.ts, which takes them as arguments so it runs outside
// Raycast too.

export function jobEnv(): JobEnv {
  return {
    jobsRoot: jobsRoot(environment.supportPath),
    workerPath: path.join(environment.assetsPath, "download-worker.cjs"),
    // Every pump a command makes writes it to the jobs folder, where a finishing worker's pump reads it.
    maxAtOnce: downloadsAtOnce(),
    // A job started, stopped or no longer watched: the menu bar shows it now rather than at its next refresh.
    onChange: () => void refreshMenuBar(),
  };
}

/**
 * Settle the downloads that finished while no command was open. Every command, widget and tool calls this as it
 * starts. Never throws: a start must not fail over bookkeeping, and what is not settled now is settled next time.
 */
export async function settleOnStart(o: { viewing?: boolean } = {}): Promise<void> {
  try {
    if (typeof environment?.supportPath !== "string" || typeof environment?.assetsPath !== "string") return;
    syncLibrary();
    // `viewing`: Download History only, which lists every job: a batch found over is shown there, and is marked as
    // told without a notification (see `settleFinishedJobs`). Nothing else shows every batch's downloads.
    const settled = await settleFinishedJobs(jobEnv(), Date.now(), { seen: o.viewing ? () => true : undefined });
    // What ended is in the history now and off the menu bar's list (a no-op in the menu bar's own runs).
    if (settled.length > 0) void refreshMenuBar();
  } catch {
    /* tried again at the next start */
  }
}
