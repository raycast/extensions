import fs from "node:fs";
import path from "node:path";
import { LOG_FILE, RUN_ARG_PREFIX } from "../lib/jobs/files.js";
import { workerExit } from "./exit.js";
import { runLibrary } from "./library.js";
import { runJob } from "./run-job.js";

// Entry of the detached download worker, bundled into assets/download-worker.cjs. It is started with
// `stdio: "ignore"`, so anything worth reading after a crash goes to worker.log in the job folder. Started with
// `library <folder>` it reads downloaded files into the library instead.

const LOG_LIMIT = 64 * 1024;

const dir = process.argv[2];
// The second argument, when there is one: `run:<id>`, the start a pump or Start Now made for this worker (see
// STARTED_FILE), or a number, which finish of a dead recording this worker is (`recovering.<n>`). A worker started by
// the previous version's commands gets neither, and runs as it did.
const second = process.argv[3];
const run = second?.startsWith(RUN_ARG_PREFIX) ? second.slice(RUN_ARG_PREFIX.length) : undefined;
const recovery = second === undefined || run !== undefined ? 0 : Number(second);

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

const library = dir === "library" && !!second;

if (!dir || (!library && (!Number.isInteger(recovery) || recovery < 0 || run === ""))) {
  process.stderr.write("usage: download-worker <job folder> [recovery attempt | run:<id>] | library <folder>\n");
  process.exit(2);
}

if (library) readLibrary(second);
else download(dir);

function readLibrary(root: string): void {
  const fail = (error: unknown) => {
    log(root, error);
    process.exit(2);
  };
  process.on("uncaughtException", fail);
  process.on("unhandledRejection", fail);
  runLibrary(root).then(() => process.exit(0), fail);
}

function download(dir: string): void {
  const { leave, fail } = workerExit({ dir, log: (error) => log(dir, error), exit: (code) => process.exit(code) });

  process.on("uncaughtException", fail);
  process.on("unhandledRejection", fail);
  runJob(dir, { recovery, ...(run !== undefined ? { run } : {}) }).then(
    // A run that ended with a site block held the site's waiting jobs itself, before its result.
    () => leave(0, true),
    (error: unknown) => {
      log(dir, error);
      return leave(2, false);
    },
  );
}
