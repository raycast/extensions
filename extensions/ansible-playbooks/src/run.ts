import { execFileSync, spawn } from "child_process";
import {
  chmodSync,
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "fs";
import { userInfo } from "os";
import { join } from "path";
import { NOTIFY, runTitle } from "./notify";
import { commandLine } from "./repo";

export interface Run {
  id: string;
  command: string;
  repo: string;
  started: number;
  pid: number;
}
export type Status = "running" | "ok" | "failed" | "aborted";

const KEEP = 30;
export const logFile = (dir: string, id: string) => join(dir, `${id}.log`);
const metaFile = (dir: string, id: string) => join(dir, `${id}.json`);
const exitFile = (dir: string, id: string) => join(dir, `${id}.exit`);

/**
 * Starts the command in its own process group so it keeps running when Raycast closes the window.
 * Logs may contain secrets because of --diff, so only the user can read them.
 */
export function startRun(dir: string, repo: string, args: string[], variables = ""): Run {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  writeFileSync(logFile(dir, id), "", { mode: 0o600 });
  const script = [
    '[ -n "$SSH_AUTH_SOCK" ] || export SSH_AUTH_SOCK="$(launchctl getenv SSH_AUTH_SOCK)"',
    // Common install locations in case the login shell does not add them
    'export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin"',
    NOTIFY,
    // All values arrive as positional parameters, so none of them is read as shell code
    "repo=$1 exit_file=$2 log_file=$3 title=$4; shift 4",
    'command -v "$1" >/dev/null || echo "$1 not found. Install Ansible, for example with: brew install ansible"',
    'cd "$repo" && "$@"',
    "code=$?",
    'echo $code > "$exit_file"',
    'notify_result "$log_file" $code "$title"',
  ].join("\n");
  // Raycast gives extensions their own environment, so set user and home explicitly
  const { username, homedir } = userInfo();
  const out = openSync(logFile(dir, id), "a");
  const parameters = [repo, exitFile(dir, id), logFile(dir, id), runTitle(args), ...args];
  const child = spawn("/bin/zsh", ["-lc", script, "zsh", ...parameters], {
    detached: true,
    stdio: ["ignore", out, out],
    env: {
      ...process.env,
      USER: username,
      LOGNAME: username,
      HOME: homedir,
      LANG: "en_US.UTF-8",
      LC_ALL: "en_US.UTF-8",
      PYTHONUNBUFFERED: "1",
      ANSIBLE_NOCOLOR: "1",
      ...parseVariables(variables),
    },
  });
  closeSync(out);
  child.unref();
  if (!child.pid) throw new Error("Could not start the process");
  const run = { id, command: commandLine(args), repo, started: Date.now(), pid: child.pid };
  writeFileSync(metaFile(dir, id), JSON.stringify(run), { mode: 0o600 });
  prune(dir);
  return run;
}

function parseVariables(text: string): Record<string, string> {
  const pairs = text.split(";").map((pair) => pair.match(/^\s*([A-Za-z_]\w*)=(.*)$/));
  return Object.fromEntries(pairs.flatMap((m) => (m ? [[m[1], m[2].trim()]] : [])));
}

/**
 * macOS reuses process IDs, so the PID alone does not identify a run. Its shell carries the run's exit file
 * as an argument, which no other process does.
 */
function isAlive(run: Run): boolean {
  try {
    const processLine = execFileSync("/bin/ps", ["-ww", "-o", "command=", "-p", String(run.pid)], { encoding: "utf8" });
    return processLine.includes(`${run.id}.exit`);
  } catch {
    return false; // ps fails if there is no such process
  }
}

export function status(dir: string, run: Run): Status {
  const exit = () => (existsSync(exitFile(dir, run.id)) ? readFileSync(exitFile(dir, run.id), "utf8").trim() : "");
  let code = exit();
  if (!code) {
    if (isAlive(run)) return "running";
    // The run may have finished between the two checks
    code = exit();
    if (!code) return "aborted";
  }
  return code === "0" ? "ok" : "failed";
}

export function listRuns(dir: string): Run[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      try {
        return [JSON.parse(readFileSync(join(dir, f), "utf8")) as Run];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.started - a.started);
}

/** Like Ctrl-C in a terminal: SIGINT to the whole process group. */
export function cancel(run: Run) {
  if (!isAlive(run)) return;
  process.kill(-run.pid, "SIGINT");
}

export function tail(path: string, bytes = 40_000): string {
  if (!existsSync(path)) return "";
  const fd = openSync(path, "r");
  try {
    const size = fstatSync(fd).size;
    const length = Math.min(size, bytes);
    const buffer = Buffer.alloc(length);
    readSync(fd, buffer, 0, length, size - length);
    const text = buffer.toString("utf8");
    return size > length
      ? `[… beginning truncated, use "Open Log" for the full log]\n${text.slice(text.indexOf("\n") + 1)}`
      : text;
  } finally {
    closeSync(fd);
  }
}

function prune(dir: string) {
  for (const run of listRuns(dir).slice(KEEP)) {
    if (status(dir, run) === "running") continue;
    for (const f of [logFile(dir, run.id), metaFile(dir, run.id), exitFile(dir, run.id)]) rmSync(f, { force: true });
  }
}
