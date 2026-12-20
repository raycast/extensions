import fs from "node:fs";
import path from "node:path";
import { pauseQueuedForSite, pumpQueue } from "../lib/jobs/client.js";
import { LOG_FILE } from "../lib/jobs/files.js";
import { RunJobEnd, runJob } from "./run-job.js";

// Entry of the detached download worker, bundled into assets/download-worker.cjs. It is started with
// `stdio: "ignore"`, so anything worth reading after a crash goes to worker.log in the job folder.

const LOG_LIMIT = 64 * 1024;

const dir = process.argv[2];
// Which finish of a dead recording this worker is (`recovering.<n>`); absent for a job's own run.
const recoveryArg = process.argv[3];
const recovery = recoveryArg === undefined ? 0 : Number(recoveryArg);

function log(dir: string, error: unknown): void {
  try {
    const file = path.join(dir, LOG_FILE);
    const text = `${new Date().toISOString()} ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`;
    let previous = "";
    try {
      previous = fs.readFileSync(file, "utf8");
    } catch {
      /* no log yet */
    }
    // Only the end is kept, so a worker that fails again and again cannot fill the disk.
    const all = Buffer.from(previous + text, "utf8");
    fs.writeFileSync(file, all.length > LOG_LIMIT ? all.subarray(all.length - LOG_LIMIT) : all, { mode: 0o600 });
  } catch {
    /* nowhere left to report to */
  }
}

function fail(error: unknown): never {
  if (dir) log(dir, error);
  process.exit(2);
}

if (!dir || !Number.isInteger(recovery) || recovery < 0) {
  process.stderr.write("usage: download-worker <job folder> [recovery attempt]\n");
  process.exit(2);
}

/**
 * Move the queue before leaving, whichever way the job ended: this worker's slot is free now, and with Raycast closed
 * nobody else would start the next waiting job. A job the site refused first holds the jobs waiting for that site
 * (they are paused, and the person resumes them once the site lets downloads through again), so that none starts
 * into the block. pumpQueue never throws; the catch is for anything around it.
 */
async function pumpThenExit(code: number, end?: RunJobEnd): Promise<never> {
  const root = path.dirname(path.resolve(dir));
  try {
    if (end?.blockedSite) await pauseQueuedForSite(root, end.blockedSite);
  } catch (error) {
    log(dir, error);
  }
  try {
    await pumpQueue({ jobsRoot: root });
  } catch (error) {
    log(dir, error);
  }
  process.exit(code);
}

process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);
runJob(dir, { recovery }).then(
  (end) => pumpThenExit(0, end),
  (error: unknown) => {
    log(dir, error);
    return pumpThenExit(2);
  },
);
