import { environment } from "@raycast/api";
import { execFile } from "child_process";
import { randomBytes } from "crypto";
import fs from "fs";
import path from "path";
import { readJson, readTail, writeJsonAtomic } from "@/lib/fs-utils";
import { descendantGroups, isSameProcess } from "@/lib/process";
import { isWindows } from "@/lib/platform";
import { ACTIVE_STATUSES, deriveStatus, displayGoal, heartbeatIsFresh } from "@/lib/runs/status";
import { loadSupervisorModule } from "@/lib/runs/supervisor";
import type { RunMeta, RunState, RunView } from "@/lib/runs/types";

const MAX_RUNS = 200;
const STDERR_TAIL_BYTES = 4000;
const UNSUPERVISED_EVENTS_LIMIT = 20 * 1024 * 1024;
const LIVENESS_WINDOW_MS = 60 * 60 * 1000;

export function runsDir(): string {
  return path.join(environment.supportPath, "runs");
}

export function runDir(id: string): string {
  return path.join(runsDir(), id);
}

export const runFiles = {
  meta: (dir: string) => path.join(dir, "meta.json"),
  state: (dir: string) => path.join(dir, "state.json"),
  events: (dir: string) => path.join(dir, "events.jsonl"),
  stderr: (dir: string) => path.join(dir, "stderr.log"),
  killed: (dir: string) => path.join(dir, "killed.json"),
  supervisorLog: (dir: string) => path.join(dir, "supervisor.log"),
};

export function newRunId(): string {
  return `${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
}

/** Rebuilds the state of a run started without a supervisor from its raw events. */
async function stateFromEvents(dir: string): Promise<RunState | null> {
  const file = runFiles.events(dir);
  let text: string;
  try {
    const { size } = await fs.promises.stat(file);
    text =
      size > UNSUPERVISED_EVENTS_LIMIT
        ? await readTail(file, UNSUPERVISED_EVENTS_LIMIT)
        : await fs.promises.readFile(file, "utf8");
  } catch {
    return null;
  }
  const { initialState, reduceEvent } = loadSupervisorModule();
  let state = { ...initialState(), supervised: false };
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      state = reduceEvent(state, JSON.parse(line));
    } catch {
      // A partial last line, or a line that is not an event.
    }
  }
  return state;
}

const RUN_ID = /^[a-z0-9]+-[0-9a-f]{6}$/;

export function isRunId(value: string): boolean {
  return RUN_ID.test(value);
}

function identityOf(meta: RunMeta) {
  return meta.identity ?? { pid: meta.pid };
}

export async function readRun(id: string, now = Date.now()): Promise<RunView | null> {
  if (!isRunId(id)) return null;
  const dir = runDir(id);
  const meta = await readJson<RunMeta>(runFiles.meta(dir));
  if (!meta) return null;
  const state = meta.supervised ? await readJson<RunState>(runFiles.state(dir)) : await stateFromEvents(dir);
  const killed = await readJson<{ at: string }>(runFiles.killed(dir));
  const killedAt = killed?.at ?? null;
  // Checking the process costs a `ps`/`tasklist` call: only do it when the
  // exit record and the heartbeat cannot settle the status.
  // A heartbeat silent for more than an hour means the supervisor is gone (a
  // sleeping machine resumes its heartbeat within seconds of waking).
  const heartbeatAge = state?.heartbeatAt ? now - Date.parse(state.heartbeatAt) : Infinity;
  const supervisedUnsettled = !heartbeatIsFresh(state, now) && (heartbeatAge < LIVENESS_WINDOW_MS || !state);
  const needsLiveness = !state?.exit && (!meta.supervised || Boolean(killedAt) || supervisedUnsettled);
  const processAlive = needsLiveness ? await isSameProcess(identityOf(meta)) : false;
  const status = deriveStatus({ meta, state, killedAt, processAlive, now });
  const isActive = ACTIVE_STATUSES.includes(status);
  const stderrTail = isActive ? "" : (await readTail(runFiles.stderr(dir), STDERR_TAIL_BYTES)).trim();
  const ended = state?.exit?.endedAt ?? (isActive ? null : (state?.heartbeatAt ?? killedAt));
  return {
    meta,
    state,
    killedAt,
    status,
    isActive,
    goal: displayGoal(meta, state),
    stderrTail,
    startedAt: new Date(meta.createdAt),
    endedAt: ended ? new Date(ended) : null,
    dir,
  };
}

export async function listRuns(): Promise<RunView[]> {
  let ids: string[] = [];
  try {
    ids = await fs.promises.readdir(runsDir());
  } catch {
    return [];
  }
  const now = Date.now();
  const runs = await Promise.all(ids.map((id) => readRun(id, now)));
  return runs
    .filter((run): run is RunView => Boolean(run))
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
    .slice(0, MAX_RUNS);
}

/** Finds a run by id, or the latest run in a project folder whose name matches. */
export async function findRun(query: { runId?: string; project?: string }): Promise<RunView | null> {
  if (query.runId) return readRun(query.runId.trim().toLowerCase());
  const runs = await listRuns();
  if (!query.project) return runs[0] ?? null;
  const wanted = query.project.trim().toLowerCase();
  return (
    runs.find((run) => path.basename(run.meta.cwd).toLowerCase() === wanted) ??
    runs.find((run) => run.meta.cwd.toLowerCase().includes(wanted)) ??
    null
  );
}

function execFileAsync(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true }, (error) => (error ? reject(error) : resolve()));
  });
}

/** Stops a run and its whole process tree, and records that the user stopped it. */
export async function killRun(run: RunView): Promise<void> {
  // The view may be seconds old: re-check that the run is still going.
  const current = await readRun(run.meta.id);
  if (!current?.isActive) return;
  const identity = identityOf(current.meta);
  if (!(await isSameProcess(identity))) return;

  const marker = runFiles.killed(run.dir);
  await writeJsonAtomic(marker, { at: new Date().toISOString() });
  try {
    if (isWindows) {
      await execFileAsync("taskkill", ["/PID", String(identity.pid), "/T", "/F"]);
    } else {
      // Read the tree before signalling: once the agent dies, its background jobs are reparented.
      const jobGroups = await descendantGroups(identity.pid);
      // Detached runs lead their own process group: signal the whole group.
      process.kill(-identity.pid, "SIGTERM");
      for (const group of jobGroups) {
        if (group <= 1 || group === identity.pid) continue;
        try {
          process.kill(-group, "SIGTERM");
        } catch {
          // Already gone.
        }
      }
    }
  } catch (error) {
    await fs.promises.rm(marker, { force: true });
    throw error;
  }
}

export async function deleteRun(run: RunView): Promise<void> {
  const current = await readRun(run.meta.id);
  if (current?.isActive || (current && (await isSameProcess(identityOf(current.meta))))) {
    throw new Error("Stop the run before deleting it.");
  }
  await fs.promises.rm(run.dir, { recursive: true, force: true });
}
