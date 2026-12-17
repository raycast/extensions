import fs from "fs";
import path from "path";
import { isWindows, samePathKey } from "@/lib/platform";
import { isSameProcess } from "@/lib/process";
import { resolveAgentDir } from "@/lib/shell-env";
import { getSettings } from "@/lib/preferences";
import { isProcessAlive, readHead, readJson, readTail } from "@/lib/fs-utils";
import type { GoalState, RunView } from "@/lib/runs/types";

const HEAD_BYTES = 64 * 1024;
const TAIL_BYTES = 256 * 1024;
const TITLE_LENGTH = 80;

export interface SessionInfo {
  id: string;
  file: string;
  cwd: string;
  createdAt: Date;
  updatedAt: Date;
  title: string;
  goal: GoalState | null;
  running: boolean;
  /** When the live process that holds the session took it, for the sessions listRunningSessions returns. */
  heldSince?: Date;
}

interface SessionHeader {
  type?: string;
  id?: string;
  cwd?: string;
  timestamp?: string;
}

interface SessionEntry {
  type?: string;
  customType?: string;
  data?: unknown;
  message?: { role?: string; content?: unknown };
  content?: unknown;
}

function parseLines(text: string, dropFirst: boolean): SessionEntry[] {
  const lines = text.split("\n");
  if (dropFirst) lines.shift();
  const entries: SessionEntry[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line) as SessionEntry);
    } catch {
      // A line cut by the byte window.
    }
  }
  return entries;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part && typeof part === "object" && "text" in part ? String((part as { text: unknown }).text) : ""))
    .join(" ");
}

function titleFrom(entries: SessionEntry[]): string {
  for (const entry of entries) {
    if (entry.type === "message" && entry.message?.role === "user") {
      const text = textOf(entry.message.content).replace(/\s+/g, " ").trim();
      if (text) return text.length > TITLE_LENGTH ? `${text.slice(0, TITLE_LENGTH - 1)}…` : text;
    }
    if (entry.type === "custom_message" && entry.customType === "session_slash_command") {
      const text = textOf(entry.content).trim();
      if (text) return text.slice(0, TITLE_LENGTH);
    }
  }
  return "Untitled session";
}

function lastGoal(entries: SessionEntry[]): GoalState | null {
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index];
    if (entry.type === "custom" && entry.customType === "thread_goal_state" && entry.data) {
      return entry.data as GoalState;
    }
  }
  return null;
}

interface LeaseOwner {
  pid?: number;
  sessionPath?: string;
  /** ISO time the lease was taken, when the process opened or resumed the session. */
  createdAt?: string;
  /** POSIX: `ps:` followed by the start time `ps -o lstart=` prints in UTC. */
  processStartId?: string;
}

/**
 * Unharnessed leaves its leases behind when it exits, so a live pid alone may be a reused one:
 * when the lease records the owner's start time, the process must still match it.
 */
async function leaseIsLive(owner: LeaseOwner): Promise<boolean> {
  if (typeof owner.pid !== "number") return false;
  const startedAt = owner.processStartId?.startsWith("ps:") ? owner.processStartId.slice(3) : undefined;
  if (!startedAt || isWindows) return isProcessAlive(owner.pid);
  return isSameProcess({ pid: owner.pid, startedAt, utc: true });
}

interface LiveLease {
  file: string;
  since?: Date;
}

function leaseTime(owner: LeaseOwner): Date | undefined {
  const time = owner.createdAt ? new Date(owner.createdAt) : undefined;
  return time && !Number.isNaN(time.getTime()) ? time : undefined;
}

/** Session files held by a live Unharnessed process, and since when, from the session leases. */
async function liveLeases(): Promise<LiveLease[]> {
  const leases = path.join(await resolveAgentDir(), "session-leases");
  let entries: string[] = [];
  try {
    entries = await fs.promises.readdir(leases);
  } catch {
    return [];
  }
  const paths = await Promise.all(
    entries
      .filter((name) => name.endsWith(".lock"))
      .map(async (name): Promise<LiveLease | null> => {
        const owner = await readJson<LeaseOwner>(path.join(leases, name, "owner.json"));
        if (!owner?.sessionPath || !(await leaseIsLive(owner))) return null;
        return { file: owner.sessionPath.replace(/^\\\\\?\\/, ""), since: leaseTime(owner) };
      }),
  );
  return paths.filter((lease): lease is LiveLease => lease !== null);
}

async function runningSessionFiles(): Promise<Set<string>> {
  return new Set((await liveLeases()).map((lease) => samePathKey(lease.file)));
}

async function readSession(file: string, running: Set<string>): Promise<SessionInfo | null> {
  try {
    const stat = await fs.promises.stat(file);
    const head = await readHead(file, HEAD_BYTES);
    const firstLine = head.slice(0, head.indexOf("\n") === -1 ? undefined : head.indexOf("\n"));
    const header = JSON.parse(firstLine) as SessionHeader;
    if (header.type !== "session" || !header.id) return null;
    const tail = stat.size > HEAD_BYTES ? await readTail(file, TAIL_BYTES) : head;
    let real = file;
    try {
      real = await fs.promises.realpath(file);
    } catch {
      // Keep the listed path.
    }
    return {
      id: header.id,
      file,
      cwd: header.cwd ?? "",
      createdAt: header.timestamp ? new Date(header.timestamp) : stat.birthtime,
      updatedAt: stat.mtime,
      title: titleFrom(parseLines(head, true)),
      goal: lastGoal(parseLines(tail, tail === head)),
      running: running.has(samePathKey(real)) || running.has(samePathKey(file)),
    };
  } catch {
    return null;
  }
}

/** Whether a live Unharnessed process holds this session file: resuming it is refused until that process ends. */
export async function sessionIsHeld(file: string): Promise<boolean> {
  const running = await runningSessionFiles();
  let real = file;
  try {
    real = await fs.promises.realpath(file);
  } catch {
    // Keep the given path.
  }
  return running.has(samePathKey(real)) || running.has(samePathKey(file));
}

/** One saved session read from its file, with its goal's last state; null when the file is missing or unreadable. */
export async function readSessionFile(file: string): Promise<SessionInfo | null> {
  return readSession(file, await runningSessionFiles());
}

const goalCache = new Map<string, { mtimeMs: number; size: number; goal: GoalState | null }>();

/**
 * The goal's last state in a session file, or null when there is none. Kept per file while its size and
 * modification time stay the same, since lists poll every few seconds and session files only grow.
 */
export async function readSessionGoal(file: string): Promise<GoalState | null> {
  try {
    const { mtimeMs, size } = await fs.promises.stat(file);
    const cached = goalCache.get(file);
    if (cached && cached.mtimeMs === mtimeMs && cached.size === size) return cached.goal;
    const text = size > TAIL_BYTES ? await readTail(file, TAIL_BYTES) : await fs.promises.readFile(file, "utf8");
    const goal = lastGoal(parseLines(text, size > TAIL_BYTES));
    goalCache.set(file, { mtimeMs, size, goal });
    return goal;
  } catch {
    return null;
  }
}

/** Sessions a live Unharnessed process holds right now, whoever started it. Newest first. */
export async function listRunningSessions(): Promise<SessionInfo[]> {
  const since = new Map<string, Date | undefined>();
  for (const lease of await liveLeases()) since.set(lease.file, lease.since);
  const running = new Set([...since.keys()].map(samePathKey));
  const sessions = await Promise.all(
    [...since].map(async ([file, heldSince]): Promise<SessionInfo | null> => {
      const session = await readSession(file, running);
      return session && { ...session, heldSince };
    }),
  );
  return sessions
    .filter((session): session is SessionInfo => Boolean(session))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/** How long the live process has held a running session: a resumed old session counts from its resume. */
export function sessionRunningSince(session: SessionInfo): Date {
  return session.heldSince ?? session.createdAt;
}

/**
 * Running sessions no active Raycast run holds. A session an active run started is shown as that run, but
 * one a finished run left behind and the user resumed in a terminal is running outside Raycast again.
 */
export function sessionsOutsideRuns(sessions: SessionInfo[], runs: RunView[]): SessionInfo[] {
  const held = new Set(
    runs
      .filter((run) => run.isActive)
      .map((run) => run.state?.sessionId)
      .filter(Boolean),
  );
  return sessions.filter((session) => !held.has(session.id));
}

export interface SessionQuery {
  project?: string;
  limit?: number;
}

/** Saved sessions, newest first. A project filters on the session folder's name or path. */
export async function listSessions(query: SessionQuery = {}): Promise<SessionInfo[]> {
  const sessionsDir = await getSessionsDir();
  let names: string[] = [];
  try {
    names = (await fs.promises.readdir(sessionsDir)).filter((name) => name.endsWith(".jsonl"));
  } catch {
    return [];
  }
  const files = await Promise.all(
    names.map(async (name) => {
      const file = path.join(sessionsDir, name);
      try {
        return { file, mtime: (await fs.promises.stat(file)).mtimeMs };
      } catch {
        return null;
      }
    }),
  );
  const ordered = files
    .filter((entry): entry is { file: string; mtime: number } => Boolean(entry))
    .sort((a, b) => b.mtime - a.mtime);

  const running = await runningSessionFiles();
  const limit = query.limit ?? 100;
  const wanted = query.project?.trim().toLowerCase();
  const sessions: SessionInfo[] = [];
  // Read in order, stopping once enough sessions match.
  for (let index = 0; index < ordered.length && sessions.length < limit; index += 20) {
    const batch = await Promise.all(ordered.slice(index, index + 20).map((entry) => readSession(entry.file, running)));
    for (const session of batch) {
      if (!session) continue;
      if (wanted && !matchesProject(session.cwd, wanted)) continue;
      if (sessions.length < limit) sessions.push(session);
    }
  }
  return sessions;
}

function matchesProject(cwd: string, wanted: string): boolean {
  const lower = cwd.toLowerCase();
  return path.basename(lower) === wanted || lower === wanted || lower.includes(wanted);
}

/**
 * The model a session last answered with, as `provider/id`: its last assistant message that did not
 * fail, else its last `model_change`. Resuming without `--model` would switch to Unharnessed's default.
 */
export async function sessionModel(file: string): Promise<string | undefined> {
  try {
    const stat = await fs.promises.stat(file);
    const head = await readHead(file, HEAD_BYTES);
    const tail = stat.size > HEAD_BYTES ? await readTail(file, TAIL_BYTES) : "";
    let changed: string | undefined;
    let answered: string | undefined;
    for (const entry of [...parseLines(head, true), ...parseLines(tail, false)]) {
      const line = entry as SessionEntry & { provider?: unknown; modelId?: unknown };
      if (line.type === "model_change" && typeof line.provider === "string" && typeof line.modelId === "string") {
        changed = `${line.provider}/${line.modelId}`;
      }
      const message = line.message as
        { role?: string; provider?: unknown; model?: unknown; stopReason?: unknown } | undefined;
      if (
        line.type === "message" &&
        message?.role === "assistant" &&
        message.stopReason !== "error" &&
        typeof message.provider === "string" &&
        typeof message.model === "string"
      ) {
        answered = `${message.provider}/${message.model}`;
      }
    }
    return answered ?? changed;
  } catch {
    return undefined;
  }
}

/** Where Unharnessed saves sessions: the preference, else `<agent dir>/sessions`. */
export async function getSessionsDir(): Promise<string> {
  return getSettings().sessionsDirOverride ?? path.join(await resolveAgentDir(), "sessions");
}

/** The session file a run wrote to, when the run has reported its session id. */
export async function sessionFileFor(sessionId: string): Promise<string> {
  return path.join(await getSessionsDir(), `${sessionId}.jsonl`);
}
