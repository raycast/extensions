// Background runs. Each run gets a record folder in the extension's
// support path (0700; files 0600) and a detached `/bin/sh fabric-bg.sh` that
// outlives Raycast. Stop only ever kills a process group whose start time and
// command still match the record, so a reused PID is never hit (ISC-28.1).

import { execFile, execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { buildArgv, type RunSpec } from "./argv";
import { modelUsed } from "./history";
import { readText } from "./loaders";
import { parseTokens, type Tokens } from "./metadata";
import { runLabel } from "./output";
import { guardDir, PathError } from "./paths";
import { type GroupSignaller, signalGroup, signalPid } from "./proc";
import { redact } from "./redact";
import type { RunStatus } from "./result";

const run = promisify(execFile);

/** What Run Again puts back in the run form: a run's choices, never its input or its variables' values. */
export type RunSettings = Pick<
  RunSpec,
  "pattern" | "profile" | "strategy" | "context" | "session" | "model" | "vendor" | "thinking" | "search"
> & {
  /** The chain's file, for a chain run. */
  chain?: string;
};

/** Picks each setting by name, so nothing else in a spec can reach the record. */
export const settingsOf = (s: RunSpec): RunSettings => ({
  pattern: s.pattern,
  chain: s.workflow?.path,
  profile: s.profile,
  strategy: s.strategy,
  context: s.context,
  session: s.session,
  model: s.model,
  vendor: s.vendor,
  thinking: s.thinking,
  search: s.search,
});

export interface RunMeta {
  id: string;
  pattern: string;
  inputLabel: string;
  startedAt: string;
  pid?: number;
  lstart?: string;
  finalDir: string;
  finalName: string;
  /** The model it ran on, as History shows it (ISC-142.1); absent in records from before it was kept. */
  model?: string;
  /** Where it ran: a Result view run is recorded when it ends (ISC-131); absent means background. */
  kind?: "foreground";
  /** Absent in records from before it was kept, which can't be run again. */
  settings?: RunSettings;
}

export type BgStatus = RunStatus;

export interface RunRecord extends RunMeta {
  status: BgStatus;
  code?: number;
  /** Failed without reporting back: no exit file, and its wrapper is gone (LOST_NOTE). */
  lost: boolean;
  /** What fabric printed, redacted. */
  stderr: string;
  /** Where the answer was saved, once done. */
  output?: string;
  /** fabric's token counts, which the wrapper copies out before redaction. */
  tokens?: Tokens;
}

/** What Fabric History calls each status. */
export const STATUS_LABEL: Record<BgStatus, string> = {
  running: "Running",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
};

/** Copy Error Output is offered only for a failed run that printed something: a successful run's stderr holds only fabric's "Output also written to…" note. */
export const canCopyError = (r: RunRecord) => r.status === "failed" && !!r.stderr.trim();

/** Run Again is offered for a run that is over and whose settings were kept. */
export const canRunAgain = (r: RunRecord) => r.status !== "running" && !!r.settings;

const FILE_NAME = /^[A-Za-z0-9_][A-Za-z0-9_. -]*\.md$/;
const ID = /^[0-9]{8}-[0-9]{6}-[a-z0-9]{6}$/;
const WRAPPER = "fabric-bg.sh";

/** "20261225-190730": a start time as an id carries it. */
const utcStamp = (iso: string) => iso.replace(/[-:]/g, "").slice(0, 15).replace("T", "-");

/** Starts with the start time in UTC, so ids sort in start order whatever the Mac's clock or time zone does (ISC-140.8). */
function newId(now: Date): string {
  const [d, t] = now.toISOString().replace(/[-:]/g, "").split(/[T.]/);
  return `${d}-${t}-${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;
}

async function ps(pid: number, field: "lstart" | "command"): Promise<string | undefined> {
  try {
    const { stdout } = await run("/bin/ps", ["-o", `${field}=`, "-p", String(pid)]);
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

function privateDir(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
}

export interface StartOptions {
  runsDir: string;
  /** Absolute path to fabric-bg.sh. */
  wrapper: string;
  fabricPath: string;
  spec: RunSpec;
  inputLabel: string;
  outputFolder: string;
  finalName: string;
  patternsRoot: string;
  /** Folders the answer is never saved into, besides patterns (paths.refusedFolders). */
  refused?: readonly string[];
  env?: NodeJS.ProcessEnv;
  now?: Date;
}

/**
 * Records a run that finished in the Result view (ISC-131) as a background run is recorded, so Fabric
 * History and the menu's Recent read every run one way and listRuns prunes it after 7 days. The
 * input is never written. The exit file goes in before meta.json, so no reader ever sees it as
 * running or lost. Returns the run's id.
 */
export function recordFinished(
  runsDir: string,
  o: {
    pattern: string;
    inputLabel: string;
    model?: string;
    settings?: RunSettings;
    startedAt: Date;
    result: { code: number | null; stdout: string; stderr: string; aborted: boolean };
  },
): string {
  privateDir(runsDir);
  const id = newId(o.startedAt);
  const dir = join(runsDir, id);
  mkdirSync(dir, { mode: 0o700 });
  const file = (name: string, text: string) => writeFileSync(join(dir, name), text, { mode: 0o600 });
  // Only a finished run keeps its answer: a stopped or failed one's partial text is never shown (ISC-140.1).
  const finished = !o.result.aborted && o.result.code === 0;
  if (finished && o.result.stdout.trim()) file("answer.md", o.result.stdout);
  file("stderr", redact(o.result.stderr));
  file("exit", String(o.result.aborted ? STOPPED_CODE : (o.result.code ?? 1)));
  const meta: RunMeta = {
    id,
    pattern: o.pattern,
    inputLabel: o.inputLabel,
    startedAt: o.startedAt.toISOString(),
    finalDir: "",
    finalName: "",
    kind: "foreground",
    ...(o.model ? { model: o.model } : {}),
    settings: o.settings,
  };
  file("meta.json", JSON.stringify(meta));
  return id;
}

/**
 * Deletes one finished run's record, answer included (ISC-134.2). Refuses a running run and any id
 * that isn't a run id, so it never reaches outside the runs folder. Answers saved to the Save Folder
 * are separate files and stay. Returns whether it deleted.
 */
export function deleteRun(runsDir: string, id: string): boolean {
  const r = readRun(runsDir, id);
  if (!r || r.status === "running") return false;
  rmSync(join(runsDir, id), { recursive: true, force: true });
  return true;
}

/** Deletes every finished run's record (Clear History, ISC-134.2); running runs stay. Returns how many went. */
export function clearFinished(runsDir: string): number {
  return runIds(runsDir).filter((id) => deleteRun(runsDir, id)).length;
}

/** Every run record's id in `runsDir`, unordered; none when the folder is missing or unreadable. */
function runIds(runsDir: string): string[] {
  try {
    return readdirSync(runsDir).filter((d) => ID.test(d));
  } catch {
    return [];
  }
}

export async function startBackground(o: StartOptions): Promise<RunMeta> {
  if (!o.fabricPath.startsWith("/")) throw new Error(`fabric path must be absolute: ${o.fabricPath}`);
  if (!FILE_NAME.test(o.finalName) || o.finalName.includes("..")) throw new PathError(`bad file name: ${o.finalName}`);
  const finalDir = guardDir(o.outputFolder, o.patternsRoot, o.refused);
  privateDir(o.runsDir);
  const now = o.now ?? new Date();
  const id = newId(now);
  const runDir = join(o.runsDir, id);
  mkdirSync(runDir, { mode: 0o700 });

  // Selected text never rides argv: it goes to a 0600 file the wrapper feeds to stdin and then deletes.
  if (o.spec.input.kind === "text")
    writeFileSync(join(runDir, "input.txt"), o.spec.input.text, { mode: 0o600, flag: "wx" });
  // Token counts (which stream the run); the answer file is still complete (probed on fabric 1.4.518).
  const argv = buildArgv({ ...o.spec, showMetadata: true, dryRun: false, output: join(runDir, "answer.md") });
  const pattern = runLabel(o.spec);

  const child = spawn("/bin/sh", [o.wrapper, runDir, finalDir, o.finalName, pattern, o.fabricPath, ...argv], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, ...o.env },
  });
  child.unref();
  const pid = child.pid;
  const meta: RunMeta = {
    id,
    pattern,
    inputLabel: o.inputLabel,
    startedAt: now.toISOString(),
    pid,
    lstart: pid ? await ps(pid, "lstart") : undefined,
    finalDir,
    finalName: o.finalName,
    model: modelUsed(o.spec),
    settings: settingsOf(o.spec),
  };
  writeFileSync(join(runDir, "meta.json"), JSON.stringify(meta), { mode: 0o600 });
  return meta;
}

const read = readText;

/**
 * Is the recorded wrapper still the process at that pid? Signal 0 asks whether the pid
 * exists (EPERM: it does, another user's); after a restart pids are reused, so a live pid
 * also has to have the recorded start time, as Stop requires.
 */
function alive(pid: number | undefined, lstart: string | undefined): boolean {
  // A record's pid comes from disk: 0, 1 or garbage is never a wrapper of ours.
  if (!pid || !Number.isInteger(pid) || pid <= 1) return false;
  if (signalPid(pid, 0) === "gone") return false;
  if (!lstart) return true; // start time never recorded: can't tell, so trust the pid
  try {
    return (
      execFileSync("/bin/ps", ["-o", "lstart=", "-p", String(pid)], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim() === lstart
    );
  } catch {
    return false;
  }
}

/** The exit the wrapper writes for a stopped run (fabric-bg.sh `finish 143`, 128 + SIGTERM). */
export const STOPPED_CODE = 143;

export const LOST_NOTE = "The run ended without reporting back (force quit, crash or restart). Nothing was saved.";

export function readRun(runsDir: string, id: string): RunRecord | undefined {
  if (!ID.test(id)) return undefined;
  const dir = join(runsDir, id);
  const raw = read(join(dir, "meta.json"));
  if (!raw) return undefined;
  let meta: RunMeta;
  try {
    meta = JSON.parse(raw) as RunMeta;
  } catch {
    return undefined;
  }
  let exit = read(join(dir, "exit"))?.trim();
  // No exit file and no wrapper process: it died without its trap running. Re-read exit
  // after the check, since the wrapper writes it just before exiting.
  const lost =
    exit === undefined && !alive(meta.pid, meta.lstart) && (exit = read(join(dir, "exit"))?.trim()) === undefined;
  const code = exit === undefined ? undefined : Number(exit);
  const status: BgStatus = lost
    ? "failed"
    : code === undefined
      ? "running"
      : code === 0
        ? "done"
        : code === STOPPED_CODE
          ? "stopped"
          : "failed";
  return {
    ...meta,
    status,
    code,
    lost,
    stderr: redact(read(join(dir, "stderr")) ?? ""),
    output: read(join(dir, "output"))?.trim(),
    tokens: parseTokens(read(join(dir, "tokens")) ?? ""),
  };
}

/** Newest first. Finished records older than `maxAgeDays` are deleted; saved answers never are (ISC-28). */
export function listRuns(runsDir: string, now = new Date(), maxAgeDays = 7): RunRecord[] {
  const ids = runIds(runsDir);
  const cutoff = now.getTime() - maxAgeDays * 86_400_000;
  const out: RunRecord[] = [];
  for (const id of ids) {
    const r = readRun(runsDir, id);
    // A lost run's selected text is deleted now; its trap never got to (ISC-26.2).
    if (r?.lost) rmSync(join(runsDir, id, "input.txt"), { force: true });
    if (r && r.status !== "running" && Date.parse(r.startedAt) < cutoff) {
      rmSync(join(runsDir, id), { recursive: true, force: true });
      continue;
    }
    if (r) out.push(r);
  }
  return out.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/**
 * The `n` newest finished runs, in Fabric History's own order (by start, newest first), so the
 * menu reads as the top of that list (ISC-130). Ids begin with the start time, so records are read
 * newest first and reading stops at the `n`th finished one: the minute tick never reads the whole
 * 7-day history (ISC-130.4). Reads only: pruning stays with listRuns (ISC-130.3).
 */
export function recentRuns(
  runsDir: string,
  n = 5,
  readOne = readRun,
  /** "background" leaves out runs watched in Raycast (ISC-132). */
  include: "all" | "background" = "all",
  /** Ids the caller already knows are running (the menu read them a moment ago), so they aren't read again. */
  skip: ReadonlySet<string> = new Set(),
  /** History's retention: a finished run older than this is gone the moment History opens, so it isn't offered. */
  now = new Date(),
  maxAgeDays = 7,
): RunRecord[] {
  const cutoff = now.getTime() - maxAgeDays * 86_400_000;
  const ids = runIds(runsDir).sort().reverse();
  const out: RunRecord[] = [];
  // Set once a record's id isn't its UTC start: it is from before ISC-140.8, and east of UTC it sorts above newer runs.
  let localIds = false;
  const nthStart = () =>
    out
      .map((r) => r.startedAt)
      .sort()
      .reverse()[n - 1];
  for (const id of ids) {
    // Among UTC ids the first `n` are the newest. With a local one, read on until no id can start later than the `n`th.
    if (out.length >= n && (!localIds || id.slice(0, 15) < utcStamp(nthStart()))) break;
    if (skip.has(id)) continue;
    const r = readOne(runsDir, id);
    if (!r || r.status === "running") continue;
    // Stop early rather than reread the whole history each minute, but not at the first expired run: ids from
    // versions before UTC ids (ISC-140.8) carry local time, so one from before a clock change or a flight west can sort above a later
    // run. A further day covers all but the longest flights (ISC-140.7).
    const startedAt = Date.parse(r.startedAt);
    if (startedAt < cutoff - 86_400_000) break;
    if (startedAt < cutoff) continue;
    if (id.slice(0, 15) !== utcStamp(r.startedAt)) localIds = true;
    if (include === "all" || r.kind !== "foreground") out.push(r);
  }
  return out.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, n);
}

/**
 * Only the running runs, for Fabric Runs' minute tick: a record with an exit file is over, so only
 * the rest are read in full. Prunes nothing (Fabric History does that).
 */
export function runningRuns(runsDir: string): RunRecord[] {
  return runIds(runsDir)
    .filter((d) => !existsSync(join(runsDir, d, "exit")))
    .map((id) => readRun(runsDir, id))
    .filter((r): r is RunRecord => r?.status === "running")
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/**
 * "stopping": signalled, but fabric's group was not gone within `waitMs`; the record turns Stopped once it is.
 * "lost": nothing to signal; the wrapper died without reporting (RunRecord.lost).
 */
export type StopOutcome = "stopped" | "stopping" | "finished" | "lost" | "refused";

export async function stopRun(
  runsDir: string,
  id: string,
  waitMs = 5000,
  /** Test seam: the race where the wrapper exits between the checks and the signal. */
  signal: GroupSignaller = signalGroup,
): Promise<StopOutcome> {
  const r = readRun(runsDir, id);
  if (!r) return "refused";
  const exitFile = join(runsDir, id, "exit");
  // Whatever the list shows as over Stop calls over too, so the two never disagree about one run.
  // A lost run isn't called finished: its wrapper died unreported, and fabric may still be running.
  if (r.lost) return "lost";
  if (r.status !== "running") return "finished";
  if (!r.pid || !r.lstart) return "refused";
  if ((await ps(r.pid, "lstart")) !== r.lstart) return "refused";
  if (!(await ps(r.pid, "command"))?.includes(WRAPPER)) return "refused";
  const exited = () => {
    const exit = read(exitFile)?.trim();
    return exit === undefined ? undefined : Number(exit) === STOPPED_CODE ? "stopped" : "finished";
  };
  const sent = signal(r.pid, "SIGTERM");
  // Gone: it ended between the checks above and the signal; the wrapper writes exit just before exiting.
  if (sent === "gone") return exited() ?? "refused";
  if (sent !== "sent") return "refused";
  // The wrapper writes exit only once fabric's whole group is gone (SIGKILL after its grace).
  const until = Date.now() + waitMs;
  for (;;) {
    const outcome = exited();
    if (outcome) return outcome;
    if (Date.now() >= until) return "stopping";
    await new Promise((res) => setTimeout(res, 50));
  }
}
