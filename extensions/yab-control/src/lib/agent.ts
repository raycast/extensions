import { ChildProcess } from "node:child_process";
import { readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { logsDirectory, runYab, spawnDetached, YabError } from "./yab";

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function readTextIfExists(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------------------------

export interface YabStatus {
  running: boolean;
  /** Path of the app bundle, for bringing Yab forward. */
  app: string;
  /** Tasks at work right now. */
  working: number;
  /** Tasks waiting for the person. */
  waiting: number;
  /** Yab is kept running in the background by `yab serve`. */
  serving: boolean;
  /** Yab runs without a window in front. */
  hidden: boolean;
  headless: boolean;
  pid?: number;
  build?: string;
}

const DEFAULT_APP_PATH = "/Applications/yab.app";

/** Whether Yab is running and how busy it is. */
export async function getStatus(): Promise<YabStatus> {
  // A stopped Yab may answer with a non-zero exit code; that is a status, not a failure.
  const { stdout } = await runYab(["status", "--json"], { timeoutMs: 8000, okExitCodes: [0, 1] });
  let raw: Partial<YabStatus> = {};
  try {
    raw = JSON.parse(stdout) as Partial<YabStatus>;
  } catch {
    raw = {};
  }
  return {
    running: raw.running === true,
    app: typeof raw.app === "string" && raw.app ? raw.app : DEFAULT_APP_PATH,
    working: Number(raw.working) || 0,
    waiting: Number(raw.waiting) || 0,
    serving: raw.serving === true,
    hidden: raw.hidden === true,
    headless: raw.headless === true,
    pid: typeof raw.pid === "number" ? raw.pid : undefined,
    build: typeof raw.build === "string" ? raw.build : undefined,
  };
}

// ---------------------------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------------------------

export interface YabSession {
  id: string;
  /** Who is working: "Claude", "Memory", or the name of an outside app. */
  agent: string;
  /** The AI plan behind it, or "external" for an app or script driving Yab itself. */
  cli: string;
  /** "starting", "running", "done", "stopped", "attached", … */
  state: string;
  title: string;
  started: string;
  finished: string | null;
  /** The task is waiting for the person. */
  waiting: boolean;
}

/** Sessions an outside app or script opened by driving Yab directly. This extension's own reads are among them. */
export function isExternalSession(session: YabSession): boolean {
  return session.cli === "external";
}

/** A task is at work from the moment Yab accepts it ("starting") until it ends. */
export function isRunning(session: YabSession): boolean {
  return session.state === "running" || session.state === "starting";
}

export function isActive(session: YabSession): boolean {
  return isRunning(session) || session.waiting;
}

/** Running and recent sessions, newest first. */
export async function listSessions(): Promise<YabSession[]> {
  const { stdout } = await runYab(["session", "list", "--json"]);
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    throw new YabError("Yab returned a session list this extension can't read.", null, stdout);
  }
  if (!Array.isArray(raw)) return [];
  return (raw as Partial<YabSession>[])
    .filter((item): item is Partial<YabSession> & { id: string } => typeof item?.id === "string")
    .map((item) => ({
      id: item.id,
      agent: item.agent ?? "",
      cli: item.cli ?? "",
      state: item.state ?? "",
      title: item.title ?? "",
      started: item.started ?? "",
      finished: item.finished ?? null,
      waiting: item.waiting === true,
    }))
    .sort((a, b) => b.started.localeCompare(a.started));
}

// ---------------------------------------------------------------------------------------------
// Task output
// ---------------------------------------------------------------------------------------------

export interface TaskOutput {
  sessionId?: string;
  /** The "· Opening example.com" lines, in order. */
  progress: string[];
  answer: string;
}

/**
 * Reads what a task prints: a `session <id>` line, progress lines that start with "  · ", then the
 * answer.
 */
export function parseTaskOutput(raw: string): TaskOutput {
  const progress: string[] = [];
  const answer: string[] = [];
  let sessionId: string | undefined;
  for (const line of raw.split("\n")) {
    const session = /^session (\S+)\s*$/.exec(line);
    if (session && !sessionId && !answer.length) {
      sessionId = session[1];
      continue;
    }
    const step = /^\s{1,4}·\s+(.*)$/.exec(line);
    if (step) {
      progress.push(step[1].trim());
      continue;
    }
    answer.push(line);
  }
  return { sessionId, progress, answer: answer.join("\n").trim() };
}

function liveLogPath(sessionId: string): string {
  return join(logsDirectory(), `live-${sessionId}.log`);
}

function writerPidPath(sessionId: string): string {
  return join(logsDirectory(), `live-${sessionId}.pid`);
}

function recordWriter(sessionId: string, child: ChildProcess): void {
  if (child.pid) writeFileSync(writerPidPath(sessionId), String(child.pid));
}

function writerIsAlive(sessionId: string): boolean {
  const pid = Number(readTextIfExists(writerPidPath(sessionId)));
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** What has been printed so far for a session this extension started or is following. */
export function readLiveOutput(sessionId: string): string | undefined {
  return readTextIfExists(liveLogPath(sessionId));
}

/**
 * Makes sure something is writing a running session's output to its log. For a task started
 * elsewhere this attaches `yab session resume ID`, which replays the progress so far and follows
 * the rest. Stopping that follower does not stop the task.
 */
export function ensureFollower(session: YabSession): void {
  // Resuming a task that waits for the person would answer for them, so those are left alone.
  if (!isRunning(session) || session.waiting) return;
  if (writerIsAlive(session.id)) return;
  recordWriter(session.id, spawnDetached(["session", "resume", session.id], liveLogPath(session.id)));
}

/**
 * `yab session resume ID` replays a session that is done without running it again. For any other
 * state it may continue the task, so only done sessions are replayed.
 */
function canReplay(session: YabSession): boolean {
  return session.state === "done" && !session.waiting;
}

/** Output of a session that is no longer running: the log when it is current, otherwise a replay. */
export async function loadFinishedOutput(session: YabSession): Promise<string> {
  const path = liveLogPath(session.id);
  const logged = readTextIfExists(path);
  if (logged !== undefined) {
    const finishedAt = session.finished ? Date.parse(session.finished) : NaN;
    // The log is current when it was last written around or after the moment the session ended.
    const current = Number.isNaN(finishedAt) || statSync(path).mtimeMs >= finishedAt - 3000;
    if (current && logged.trim()) return logged;
  }
  if (!canReplay(session)) return logged ?? "";
  const { stdout } = await runYab(["session", "resume", session.id], { timeoutMs: 30_000 });
  writeFileSync(path, stdout);
  return stdout;
}

// ---------------------------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------------------------

export type TaskAccess = "browser" | "full";
export type TaskPlan = "claude" | "codex" | "cursor";
export type TaskEffort = "low" | "medium" | "high" | "xhigh" | "max";

export interface TaskRequest {
  prompt: string;
  /** "browser" for website work; "full" adds this Mac's files and terminal. */
  access: TaskAccess;
  /** Leave out to use the plan selected in Yab. */
  plan?: TaskPlan;
  model?: string;
  effort?: TaskEffort;
  /** Refuse steps that need a person instead of waiting for one. */
  noPerson?: boolean;
}

/**
 * Says what is wrong with a task's wording, or nothing when it is fine. `yab` reads its first
 * argument as a command (`status`, `quit`), an option or an address to open when it looks like
 * one, so a task has to be a few plain words.
 */
export function validateTaskPrompt(prompt: string): string | undefined {
  const text = prompt.trim();
  if (!text) return "Describe what the agent should do";
  if (text.startsWith("-")) return "Start with a word, not a dash";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return "Start with what to do, then the address";
  if (!/\s/.test(text)) return "Describe the task in a few words";
  return undefined;
}

export function buildTaskArguments(request: TaskRequest): string[] {
  const args = [request.prompt.trim(), "--access", request.access];
  if (request.plan) args.push("--cli", request.plan);
  if (request.model?.trim()) args.push("--model", request.model.trim());
  if (request.effort) args.push("--effort", request.effort);
  if (request.noPerson) args.push("--no-person");
  return args;
}

/**
 * Hands a task to Yab's agent and returns its session id as soon as Yab reports it. The task keeps
 * running on its own; its output is read with `readLiveOutput`.
 */
export async function startTask(request: TaskRequest): Promise<string> {
  const problem = validateTaskPrompt(request.prompt);
  if (problem) throw new YabError(problem);

  const pendingLog = join(logsDirectory(), `task-${Date.now()}-${process.pid}.log`);
  const child = spawnDetached(buildTaskArguments(request), pendingLog);
  let exitCode: number | null | undefined;
  child.on("exit", (code) => (exitCode = code));

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const exited = exitCode !== undefined;
    const text = readTextIfExists(pendingLog) ?? "";
    const { sessionId } = parseTaskOutput(text);
    if (sessionId) {
      renameSync(pendingLog, liveLogPath(sessionId));
      recordWriter(sessionId, child);
      return sessionId;
    }
    if (exited) {
      rmSync(pendingLog, { force: true });
      throw new YabError(text.trim() || `The yab command exited with code ${exitCode}.`, exitCode ?? null, text);
    }
    await sleep(150);
  }
  throw new YabError("Yab didn't report the task within 30 seconds. Look for it in Agent Sessions.");
}

/** How long a reply may take to show up in the session before it counts as unconfirmed. */
const REPLY_CONFIRM_MS = 15_000;

/**
 * Continues a session with the person's reply or a new instruction, logging the new turn. Resolves
 * once Yab reports that it is working in that session, and rejects when the reply didn't get there.
 */
export async function continueSession(sessionId: string, message: string): Promise<void> {
  // Yab forgets its sessions when it restarts, and starts a new task for an id it doesn't know.
  const sessions = await listSessions();
  if (!sessions.some((session) => session.id === sessionId)) {
    throw new YabError("Yab no longer has this session. Run the task again instead.");
  }

  // The turn is logged apart from the session's log until Yab takes it, so a reply that fails
  // leaves the output already shown untouched.
  const pendingLog = join(logsDirectory(), `reply-${Date.now()}-${process.pid}.log`);
  const child = spawnDetached(["session", "resume", sessionId, message], pendingLog);
  let exitCode: number | null | undefined;
  let launchFailure: Error | undefined;
  child.on("exit", (code) => (exitCode = code));
  child.on("error", (error) => (launchFailure = error));

  const follow = (id: string) => {
    renameSync(pendingLog, liveLogPath(id));
    recordWriter(id, child);
  };

  const deadline = Date.now() + REPLY_CONFIRM_MS;
  while (Date.now() < deadline) {
    if (launchFailure) {
      rmSync(pendingLog, { force: true });
      throw new YabError(`The yab command couldn't start: ${launchFailure.message}`);
    }
    const exited = exitCode !== undefined;
    const text = readTextIfExists(pendingLog) ?? "";
    const reported = parseTaskOutput(text).sessionId;
    if (reported === sessionId) {
      follow(sessionId);
      return;
    }
    if (reported) {
      follow(reported);
      throw new YabError(
        `Yab started a new session (${reported}) instead of continuing this one. Look for it in Agent Sessions.`,
      );
    }
    if (exited) {
      if (exitCode === 0) {
        follow(sessionId);
        return;
      }
      rmSync(pendingLog, { force: true });
      throw new YabError(text.trim() || `The yab command exited with code ${exitCode}.`, exitCode ?? null, text);
    }
    await sleep(150);
  }
  // Still going with nothing to show for it: keep its output, but don't call the reply sent.
  follow(sessionId);
  throw new YabError("Yab didn't confirm the reply within 15 seconds. Check the session before sending it again.");
}

interface BriefResult {
  exited: boolean;
  exitCode: number | null;
  output: string;
}

/**
 * Runs a command that may answer at once or may keep following a task. Waits a few seconds for it;
 * if it is still going by then it is left to finish on its own.
 */
async function runBriefly(args: string[], waitMs: number): Promise<BriefResult> {
  const log = join(logsDirectory(), `command-${Date.now()}-${process.pid}.log`);
  const child = spawnDetached(args, log);
  let exitCode: number | null | undefined;
  child.on("exit", (code) => (exitCode = code));
  const deadline = Date.now() + waitMs;
  while (exitCode === undefined && Date.now() < deadline) await sleep(100);
  const output = (readTextIfExists(log) ?? "").trim();
  const exited = exitCode !== undefined;
  if (exited) rmSync(log, { force: true });
  return { exited, exitCode: exitCode ?? null, output };
}

/** Redirects a running task ("steer") or adds work after its current request ("queue"). */
export async function sendToSession(kind: "steer" | "queue", sessionId: string, message: string): Promise<void> {
  const result = await runBriefly(["session", kind, sessionId, message], 4000);
  if (result.exited && result.exitCode !== 0) {
    throw new YabError(result.output || `The yab command exited with code ${result.exitCode}.`, result.exitCode);
  }
}

/**
 * Stops a task. `yab session stop` can report an error even when it worked, so the outcome is read
 * from the session itself.
 */
export async function stopSession(sessionId: string): Promise<YabSession | undefined> {
  const result = await runBriefly(["session", "stop", sessionId], 5000);
  const deadline = Date.now() + 6000;
  let session: YabSession | undefined;
  do {
    session = (await listSessions()).find((item) => item.id === sessionId);
    if (!session || !isRunning(session)) return session;
    await sleep(400);
  } while (Date.now() < deadline);
  throw new YabError(result.output || "Yab didn't stop the task.", result.exitCode);
}

// ---------------------------------------------------------------------------------------------
// Routines
// ---------------------------------------------------------------------------------------------

export interface Routine {
  id: string;
  schedule: string;
  prompt: string;
  /** What Yab prints under the routine, such as "First run 30 Nov 2027 at 9:00". */
  detail: string;
  paused: boolean;
}

/**
 * Reads `yab every list`, which has no JSON form. Each routine is a line of
 * `id  schedule  what to do`, followed by indented lines about its next run.
 */
export function parseRoutines(text: string): Routine[] {
  const routines: Routine[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const head = /^(\S+) {2,}(.+?) {2,}(.*)$/.exec(line);
    if (head) {
      routines.push({ id: head[1], schedule: head[2].trim(), prompt: head[3].trim(), detail: "", paused: false });
      continue;
    }
    const current = routines[routines.length - 1];
    if (current && /^\s/.test(line)) {
      current.detail = current.detail ? `${current.detail}\n${line.trim()}` : line.trim();
      if (/\bpaused\b/i.test(line)) current.paused = true;
    }
  }
  return routines;
}

export async function listRoutines(): Promise<Routine[]> {
  const { stdout } = await runYab(["every", "list"]);
  return parseRoutines(stdout);
}

const ROUTINE_COMMANDS = ["list", "run", "pause", "resume", "remove"];

/** Says what is wrong with a schedule, or nothing. Yab reads these words as commands, not schedules. */
export function validateSchedule(schedule: string): string | undefined {
  const text = schedule.trim();
  if (!text) return "Say when it should run, such as weekdays 9:00";
  if (text.startsWith("-")) return "Start with a word, not a dash";
  if (ROUTINE_COMMANDS.includes(text.toLowerCase())) return "That word is a command, not a schedule";
  return undefined;
}

/** Schedules a task. Returns what Yab said, such as "Routine 1s0i6 set for yearly nov 30 9:00." */
export async function createRoutine(schedule: string, prompt: string): Promise<string> {
  const problem = validateSchedule(schedule);
  if (problem) throw new YabError(problem);
  if (!prompt.trim()) throw new YabError("Describe what the agent should do");
  const { stdout } = await runYab(["every", schedule.trim(), prompt.trim()]);
  return stdout.trim();
}

export async function removeRoutine(id: string): Promise<string> {
  return (await runYab(["every", "remove", id])).stdout.trim();
}

/** Runs a routine now, without waiting for the task it starts. */
export async function runRoutineNow(id: string): Promise<string> {
  const result = await runBriefly(["every", "run", id], 4000);
  if (result.exited && result.exitCode !== 0) {
    throw new YabError(result.output || `The yab command exited with code ${result.exitCode}.`, result.exitCode);
  }
  return result.output;
}

// ---------------------------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------------------------

export interface Skill {
  name: string;
  description: string;
  /** Sites the skill applies to; empty for a system skill. */
  sites: string[];
}

/** Reads `yab skills list`: lines of `- name: description (site.com, other.com)`. */
export function parseSkills(text: string): Skill[] {
  const skills: Skill[] = [];
  for (const line of text.split("\n")) {
    const match = /^- ([^:]+): (.*)$/.exec(line.trim());
    if (!match) continue;
    let description = match[2].trim();
    let sites: string[] = [];
    const trailing = /\s*\(([^()]+)\)$/.exec(description);
    if (trailing) {
      const candidates = trailing[1].split(",").map((site) => site.trim());
      // Only a list of hostnames counts as sites; other brackets are part of the description.
      if (candidates.every((site) => /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(site))) {
        sites = candidates;
        description = description.slice(0, trailing.index).trim();
      }
    }
    skills.push({ name: match[1].trim(), description, sites });
  }
  return skills;
}

export async function listSkills(): Promise<Skill[]> {
  const { stdout } = await runYab(["skills", "list"]);
  return parseSkills(stdout);
}

/** A skill's instructions. Yab prints the skill's name as a first heading, which the list already shows. */
export async function showSkill(name: string): Promise<string> {
  const { stdout } = await runYab(["skills", "show", name]);
  const lines = stdout.split("\n");
  if (lines[0]?.trim() !== `# ${name}`) return stdout;
  return lines.slice(1).join("\n").replace(/^\n+/, "");
}

export async function skillsPath(): Promise<string> {
  return (await runYab(["skills", "path"])).stdout.trim();
}

// ---------------------------------------------------------------------------------------------
// Memory
// ---------------------------------------------------------------------------------------------

export interface MemoryMatch {
  file: string;
  line: number;
  text: string;
}

/** Reads `yab memory search`: blocks of `file.md:12` followed by the matching text. */
export function parseMemorySearch(text: string): MemoryMatch[] {
  const matches: MemoryMatch[] = [];
  let current: MemoryMatch | undefined;
  for (const line of text.split("\n")) {
    const head = /^(\S.*\.md):(\d+)\s*$/.exec(line);
    if (head) {
      current = { file: head[1], line: Number(head[2]), text: "" };
      matches.push(current);
      continue;
    }
    if (current) current.text = current.text ? `${current.text}\n${line}` : line;
  }
  return matches.map((match) => ({ ...match, text: match.text.trim() }));
}

export async function searchMemory(words: string): Promise<MemoryMatch[]> {
  const query = words.trim();
  if (!query || query.startsWith("-")) return [];
  // No match may be reported with a non-zero exit code; that is an empty result, not a failure.
  const { stdout, exitCode } = await runYab(["memory", "search", query], { okExitCodes: [0, 1] });
  return exitCode === 0 ? parseMemorySearch(stdout) : [];
}

export async function listMemoryPages(): Promise<string[]> {
  const { stdout } = await runYab(["memory", "list"]);
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.endsWith(".md"));
}

export async function showMemoryPage(file: string): Promise<string> {
  return (await runYab(["memory", "show", file])).stdout;
}

export async function memoryPath(): Promise<string> {
  return (await runYab(["memory", "path"])).stdout.trim();
}

/** Removes logs of tasks that ended long ago, so the support folder doesn't grow without bound. */
export function pruneLogs(olderThanDays = 14): void {
  const directory = logsDirectory();
  const cutoff = Date.now() - olderThanDays * 24 * 60 * 60 * 1000;
  let names: string[] = [];
  try {
    names = readdirSync(directory);
  } catch {
    return;
  }
  for (const name of names) {
    const path = join(directory, name);
    try {
      if (statSync(path).mtimeMs < cutoff) rmSync(path, { force: true });
    } catch {
      // A log that can't be removed now is tried again next time.
    }
  }
}
