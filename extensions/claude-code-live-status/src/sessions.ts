import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { oneLine, readTranscript, type Transcript } from "./transcript";

const run = promisify(execFile);
const HOUR = 3_600_000;

export type State = "attention" | "ready" | "working" | "idle";

export type Session = {
  id: string;
  pid: number;
  title: string;
  folder: string;
  state: State;
  detail: string;
  /** When the current state began, in milliseconds. */
  since: number;
  /** When the last turn ended. Marking a session as seen covers everything up to this moment. */
  endedAt: number;
  /** Set for sessions of the Claude desktop app. */
  desktopId?: string;
};

export type Result = { kind: "ok"; sessions: Session[] } | { kind: "missing" } | { kind: "error"; message: string };

/** Everything worth keeping between two runs of the widget. */
export type Memory = {
  transcripts: Record<string, Transcript>;
  paths: Record<string, string>;
  seen: Record<string, number>;
};
export const emptyMemory = (): Memory => ({ transcripts: {}, paths: {}, seen: {} });

type Entry = {
  pid: number;
  sessionId: string;
  cwd: string;
  name: string;
  status: string;
  waitingFor: string;
  statusUpdatedAt: number;
  procStart: string;
  entrypoint: string;
  kind: string;
  hostSessionId?: string;
};
type Desktop = { title: string; hidden: boolean; focusedAt: number; endedAt: number };

export type Options = {
  configFolder: string;
  desktopFolder: string;
  /** The Claude desktop app is in front, so its most recently focused session is being looked at. */
  watchingDesktop: boolean;
  now?: number;
};

export const defaultFolders = {
  config: join(homedir(), ".claude"),
  desktop: join(homedir(), "Library/Application Support/Claude/claude-code-sessions"),
};

const text = (value: unknown) => (typeof value === "string" ? value : "");
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

function readJson(path: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(readFileSync(path, "utf8"));
    return value && typeof value === "object" ? value : undefined;
  } catch {
    return undefined;
  }
}

function toEntry(raw: Record<string, unknown> | undefined): Entry | undefined {
  if (!raw || !number(raw.pid) || !text(raw.sessionId)) return undefined;
  return {
    pid: number(raw.pid),
    sessionId: text(raw.sessionId),
    cwd: text(raw.cwd),
    name: text(raw.name),
    status: text(raw.status),
    waitingFor: text(raw.waitingFor),
    statusUpdatedAt: number(raw.statusUpdatedAt),
    procStart: text(raw.procStart),
    entrypoint: text(raw.entrypoint),
    kind: text(raw.kind),
    hostSessionId: text(raw.hostSessionId) || undefined,
  };
}

/** Sessions someone is talking to. Scripts and SDK runs have nobody to wait for. */
const isInteractive = (e: Entry) => (e.kind === "" || e.kind === "interactive") && !e.entrypoint.startsWith("sdk");

/**
 * Files of crashed sessions stay behind and their process ID may belong to another program by now.
 * Both times are compared up to a time zone, because Claude Code writes the start time without one.
 */
export function isSameStart(recorded: string, actual: string): boolean {
  const a = Date.parse(recorded + " UTC");
  const b = Date.parse(actual + " UTC");
  if (Number.isNaN(a) || Number.isNaN(b)) return true;
  const difference = Math.abs(a - b) / 1000;
  const remainder = difference % 900;
  return difference <= 14 * 3600 + 2 && Math.min(remainder, 900 - remainder) <= 2;
}

const verified = new Set<string>();

async function keepAlive(entries: Entry[]): Promise<Entry[]> {
  const key = (e: Entry) => `${e.pid} ${e.procStart}`;
  const running = entries.filter((e) => {
    try {
      process.kill(e.pid, 0);
      return true;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "EPERM";
    }
  });
  const unknown = running.filter((e) => e.procStart && !verified.has(key(e)));
  const starts = new Map<number, string>();
  if (unknown.length > 0) {
    try {
      const { stdout } = await run("/bin/ps", ["-o", "pid=,lstart=", "-p", unknown.map((e) => e.pid).join(",")], {
        env: { LC_ALL: "C", TZ: "UTC" },
      });
      for (const line of stdout.split("\n")) {
        const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(line);
        if (match) starts.set(Number(match[1]), match[2]);
      }
    } catch {
      // Without process times, trust the process ID.
    }
  }
  return running.filter((e) => {
    const start = starts.get(e.pid);
    if (start !== undefined && !isSameStart(e.procStart, start)) return false;
    if (start !== undefined) verified.add(key(e));
    return true;
  });
}

function subfolders(path: string): string[] {
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => join(path, d.name));
  } catch {
    return [];
  }
}

function find(memory: Memory, key: string, candidates: () => Iterable<string>): string | undefined {
  const known = memory.paths[key];
  if (known && existsSync(known)) return known;
  for (const path of candidates()) if (existsSync(path)) return (memory.paths[key] = path);
  return undefined;
}

function readDesktop(memory: Memory, folder: string, id: string): Desktop | undefined {
  const path = find(memory, id, function* () {
    for (const account of subfolders(folder)) for (const org of subfolders(account)) yield join(org, `${id}.json`);
  });
  const raw = path ? readJson(path) : undefined;
  if (!raw) return undefined;
  return {
    title: text(raw.title),
    hidden: raw.isArchived === true || text(raw.scheduledTaskId) !== "",
    focusedAt: number(raw.lastFocusedAt),
    endedAt: number(raw.lastTurnEdgeAt),
  };
}

function loadTranscript(memory: Memory, configFolder: string, e: Entry): Transcript | undefined {
  const projects = join(configFolder, "projects");
  const file = `${e.sessionId}.jsonl`;
  const path = find(memory, e.sessionId, function* () {
    yield join(projects, e.cwd.replace(/[^a-zA-Z0-9]/g, "-"), file);
    for (const project of subfolders(projects)) yield join(project, file);
  });
  if (!path) return undefined;
  try {
    return (memory.transcripts[e.sessionId] = readTranscript(path, memory.transcripts[e.sessionId]));
  } catch {
    return memory.transcripts[e.sessionId];
  }
}

export function folderName(cwd: string): string {
  if (cwd.includes("/scratch-workspaces/")) return "No project";
  return basename(cwd.split("/.claude/worktrees/")[0]);
}

export function decideState(status: string, isSeen: boolean, t: Transcript | undefined): State {
  if (status === "waiting") return "attention";
  if (status === "busy") return "working";
  if (status !== "idle" || !t || t.interrupted) return "idle";
  if (t.ask && t.blocking) return "attention";
  if (isSeen) return "idle";
  return t.ask ? "attention" : "ready";
}

export function describe(state: State, status: string, waitingFor: string, t: Transcript | undefined): string {
  if (status === "waiting") {
    const question = t?.pending.find((call) => call.name === "AskUserQuestion");
    if (question) return question.label || "Has a question for you";
    if (t?.pending.some((call) => call.name === "ExitPlanMode")) return "Plan ready for your review";
    if (waitingFor !== "permission prompt") return "Waiting for your reply";
    // With several calls at once, or a subagent, the transcript doesn't say which one is asking.
    const [call, ...others] = t?.pending ?? [];
    const isCertain = call && others.length === 0 && call.name !== "Agent" && call.name !== "Task";
    return isCertain ? `Allow? ${call.label}` : "Needs your permission";
  }
  if (state === "working") {
    const step = t?.plan.find((s) => s.status === "in_progress");
    if (!t || !step) return t?.lastTool || "Working";
    const done = t.plan.filter((s) => s.status === "completed").length;
    return `${Math.min(done + 1, t.plan.length)}/${t.plan.length}  ${step.text}`;
  }
  return t?.ask || t?.recap || t?.text || (state === "idle" ? "Idle" : "Finished");
}

const ORDER: State[] = ["attention", "ready", "working", "idle"];

export async function loadSessions(memory: Memory, options: Options): Promise<Result> {
  const now = options.now ?? Date.now();
  const folder = join(options.configFolder, "sessions");
  if (!existsSync(options.configFolder)) return { kind: "missing" };
  let files: string[] = [];
  if (existsSync(folder)) {
    try {
      files = readdirSync(folder).filter((name) => name.endsWith(".json"));
    } catch (error) {
      return { kind: "error", message: error instanceof Error ? error.message : String(error) };
    }
  }

  const entries = files.map((name) => toEntry(readJson(join(folder, name)))).filter((e) => e !== undefined);
  const live = (await keepAlive(entries.filter(isInteractive)))
    .map((e) => ({
      e,
      desktop: e.hostSessionId ? readDesktop(memory, options.desktopFolder, e.hostSessionId) : undefined,
    }))
    .filter(({ desktop }) => !desktop?.hidden);
  const lastFocus = Math.max(0, ...live.map(({ desktop }) => desktop?.focusedAt ?? 0));

  const sessions = live.map(({ e, desktop }): Session => {
    const t = loadTranscript(memory, options.configFolder, e);
    // The status time moves when Claude restarts, so it can't say when the work ended.
    const endedAt = desktop?.endedAt || t?.repliedAt || 0;
    if (options.watchingDesktop && e.status === "idle" && desktop && desktop.focusedAt === lastFocus)
      memory.seen[e.sessionId] = Math.max(memory.seen[e.sessionId] ?? 0, endedAt);
    // A terminal doesn't say when somebody looked at it, so its results step aside sooner.
    const expired = now - endedAt > (desktop ? 24 : 1) * HOUR;
    const isSeen = expired || Math.max(desktop?.focusedAt ?? 0, memory.seen[e.sessionId] ?? 0) >= endedAt;
    const state = decideState(e.status, isSeen, t);
    return {
      id: e.sessionId,
      pid: e.pid,
      title: oneLine(desktop?.title) || oneLine(e.name) || folderName(e.cwd) || "Untitled session",
      folder: folderName(e.cwd),
      state,
      detail: describe(state, e.status, e.waitingFor, t),
      since: (e.status === "idle" ? endedAt : 0) || e.statusUpdatedAt || now,
      endedAt,
      desktopId: e.hostSessionId,
    };
  });

  // Forget sessions that are gone.
  const ids = new Set(live.flatMap(({ e }) => [e.sessionId, e.hostSessionId ?? ""]));
  for (const store of [memory.transcripts, memory.paths, memory.seen] as Record<string, unknown>[])
    for (const id of Object.keys(store)) if (!ids.has(id)) delete store[id];

  sessions.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || b.since - a.since);
  return { kind: "ok", sessions };
}

/** The app whose window the session runs in: a terminal or an editor. */
export function owningApp(pid: number, processes: string): string | undefined {
  const parents = new Map<number, { parent: number; path: string }>();
  for (const line of processes.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (match) parents.set(Number(match[1]), { parent: Number(match[2]), path: match[3] });
  }
  // Claude Code itself may be packaged as claude.app, which has no window to show.
  let current = parents.get(pid)?.parent;
  for (let depth = 0; current && current > 1 && depth < 20; depth++) {
    const found = parents.get(current);
    const app = /^(\/.*?\.app)\/Contents\//.exec(found?.path ?? "")?.[1];
    if (app && !app.endsWith("/claude.app")) return app;
    current = found?.parent;
  }
  return undefined;
}

export async function findOwningApp(pid: number): Promise<string | undefined> {
  const { stdout } = await run("/bin/ps", ["-axo", "pid=,ppid=,comm="], { maxBuffer: 16_000_000 });
  return owningApp(pid, stdout);
}
