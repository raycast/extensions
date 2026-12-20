import fs from "node:fs";
import path from "node:path";
import { LOG_FILE } from "../lib/jobs/files.js";
import { runJob } from "./run-job.js";

// Entry of the detached download worker, bundled into assets/download-worker.cjs. It is started with
// `stdio: "ignore"`, so anything worth reading after a crash goes to worker.log in the job folder.

const LOG_LIMIT = 64 * 1024;

const dir = process.argv[2];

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

if (!dir) {
  process.stderr.write("usage: download-worker <job folder>\n");
  process.exit(2);
}

process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);
runJob(dir).then(() => process.exit(0), fail);
