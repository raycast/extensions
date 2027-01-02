import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, existsSync, fstatSync, openSync, readSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { uptime } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";

/**
 * Every run is a folder: `job.json` (written here), `log` (the output) and `result` (exit code and final folder).
 * The shell itself writes the last two, so a job goes on and is recorded even when Raycast closes the extension.
 */
export interface Job {
  id: string;
  command: string;
  cwd: string;
  pid: number;
  startedAt: number;
}

export interface JobState extends Job {
  status: "running" | "done" | "failed" | "stopped";
  exitCode?: number;
  endedAt?: number;
  /** The folder the shell was in at the end, so that `cd` carries over to the next command. */
  endCwd?: string;
}

const MAX_JOBS = 100;

// The command arrives in a variable and is never pasted into the script, so quotes and `$` need no escaping.
// `set +m` keeps child processes in the job's process group, so that Stop reaches all of them.
const WRAPPER = `__rc_c=$RC_COMMAND; __rc_d=$RC_DIR; __rc_n=$RC_NOTIFY; unset RC_COMMAND RC_DIR RC_NOTIFY
set +m
__rc_end() {
  printf '%s\\n%s\\n' "$1" "$PWD" >"$__rc_d/result.tmp"
  command mv -f "$__rc_d/result.tmp" "$__rc_d/result"
  if [ -n "$__rc_n" ]; then
    if [ "$1" = 0 ]; then __rc_t='Command finished'; else __rc_t="Command failed (exit code $1)"; fi
    /usr/bin/osascript -e 'on run a' -e 'display notification (item 2 of a) with title (item 1 of a)' -e 'end run' "$__rc_t" "$__rc_c"
  fi
}
trap '__rc_end $?' EXIT
exec >"$__rc_d/log" 2>&1
eval "$__rc_c"`;

/** zsh and bash run the wrapper as it is. Users of other shells get zsh, which every Mac has. */
export function pickShell(shell = process.env.SHELL): string {
  return shell && /\/(zsh|bash)$/.test(shell) ? shell : "/bin/zsh";
}

export async function startJob(
  root: string,
  command: string,
  cwd: string,
  options: { shell?: string; notify?: boolean } = {},
): Promise<Job> {
  // Otherwise spawn reports a missing folder as a missing shell.
  const isFolder = await stat(cwd).then(
    (stats) => stats.isDirectory(),
    () => false,
  );
  if (!isFolder) throw new Error(`Folder not found: ${cwd}`);

  const id = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  const directory = path.join(root, id);
  await mkdir(directory, { recursive: true });
  // A login and interactive shell has the same PATH, aliases and functions as a terminal.
  const child = spawn(pickShell(options.shell), ["-l", "-i", "-c", WRAPPER], {
    cwd,
    detached: true,
    stdio: "ignore",
    env: {
      ...process.env,
      PWD: cwd, // Keeps the path as typed when it goes through a symbolic link, such as /tmp.
      RC_COMMAND: command,
      RC_DIR: directory,
      RC_NOTIFY: options.notify ? "1" : "",
      // There is no terminal: pagers would wait for a key, and Python would hold back its output.
      TERM: "dumb",
      PAGER: "cat",
      GIT_PAGER: "cat",
      PYTHONUNBUFFERED: "1",
    },
  });
  const pid = await new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("spawn", () => resolve(child.pid as number));
  });
  child.unref();

  const job: Job = { id, command, cwd, pid, startedAt: Date.now() };
  await writeFile(path.join(directory, "job.tmp"), JSON.stringify(job));
  await rename(path.join(directory, "job.tmp"), path.join(directory, "job.json"));
  return job;
}

function isAlive({ pid, startedAt }: Job): boolean {
  // After a restart of the Mac the process ID may belong to another program, which Stop must never reach.
  if (startedAt < Date.now() - uptime() * 1000) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function readResult(directory: string): Promise<Partial<JobState> | undefined> {
  const file = path.join(directory, "result");
  try {
    const [text, { mtimeMs }] = await Promise.all([readFile(file, "utf8"), stat(file)]);
    const [code, ...rest] = text.split("\n");
    const exitCode = Number(code);
    return {
      status: exitCode === 0 ? "done" : "failed",
      exitCode,
      endedAt: mtimeMs,
      endCwd: rest.join("\n").trimEnd(),
    };
  } catch {
    return undefined;
  }
}

export async function readState(root: string, job: Job): Promise<JobState> {
  const directory = path.join(root, job.id);
  // Check the process first: a job that ends in between has written its result by the time it is read.
  const alive = isAlive(job);
  const result = await readResult(directory);
  const state: JobState = { ...job, status: alive ? "running" : "stopped", ...result };
  // Shells exit with different codes after a signal, so Stop leaves its own mark.
  return state.status !== "running" && existsSync(path.join(directory, "stopped"))
    ? { ...state, status: "stopped" }
    : state;
}

/** Newest first. Finished jobs beyond the limit are deleted. */
export async function listJobs(root: string): Promise<JobState[]> {
  await mkdir(root, { recursive: true });
  const ids = (await readdir(root)).filter((name) => /^\d+-/.test(name)).sort((a, b) => parseInt(b) - parseInt(a));
  const jobs = await Promise.all(
    ids.map(async (id) => {
      try {
        return await readState(root, JSON.parse(await readFile(path.join(root, id, "job.json"), "utf8")) as Job);
      } catch {
        return undefined; // Still being created, or damaged.
      }
    }),
  );
  const found = jobs.filter((job) => job !== undefined);
  const old = found.slice(MAX_JOBS).filter(({ status }) => status !== "running");
  await Promise.all(old.map(({ id }) => deleteJob(root, id)));
  return found.filter((job) => !old.includes(job));
}

export async function stopJob(root: string, job: Job): Promise<void> {
  if (!isAlive(job)) return;
  await writeFile(path.join(root, job.id, "stopped"), "");
  const signal = (name: NodeJS.Signals) => {
    try {
      process.kill(-job.pid, name);
    } catch {
      // Already gone.
    }
  };
  signal("SIGINT");
  signal("SIGTERM");
  for (let i = 0; i < 20 && isAlive(job); i++) await sleep(100);
  if (isAlive(job)) signal("SIGKILL");
}

export async function deleteJob(root: string, id: string): Promise<void> {
  await rm(path.join(root, id), { recursive: true, force: true });
}

export function logPath(root: string, id: string): string {
  return path.join(root, id, "log");
}

/** Reads the end of the output. `limit` keeps a huge log from filling the extension's memory. */
export function readOutput(root: string, id: string, limit = 64 * 1024): { text: string; isCut: boolean } {
  let file: number;
  try {
    file = openSync(logPath(root, id), "r");
  } catch {
    return { text: "", isCut: false }; // The shell has not started writing yet.
  }
  try {
    const { size } = fstatSync(file);
    const buffer = Buffer.alloc(Math.min(size, limit));
    readSync(file, buffer, 0, buffer.length, size - buffer.length);
    return { text: cleanOutput(buffer.toString("utf8")), isCut: size > limit };
  } finally {
    closeSync(file);
  }
}

/** Removes colors and cursor codes, and keeps only the final state of lines that a progress bar redraws. */
export function cleanOutput(raw: string): string {
  return stripVTControlCharacters(raw)
    .split("\n")
    .map((line) => line.replace(/\r+$/, "").split("\r").at(-1) ?? "")
    .join("\n")
    .trimEnd();
}
