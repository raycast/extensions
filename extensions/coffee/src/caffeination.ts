import { environment, LocalStorage } from "@raycast/api";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, rmdir, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { startDisplaySleepWatcher } from "./displaySleep";
import { parseCaffeinateTimeout } from "./duration";
import { startScreenSaverWatcher } from "./screenSaver";

export type CaffeinationReason =
  | { kind: "while"; appName: string }
  | { kind: "for"; endsAt: string }
  | { kind: "until"; until: string }
  | { kind: "schedule"; day: string; from: string; to: string; endsAt?: string };

/** What a session keeps from sleeping for its whole run. */
export interface SessionPrevention {
  display: boolean;
  system: boolean;
  /** macOS -s, which keeps the system awake only on AC power. */
  systemOnAC: boolean;
}

export interface CaffeinationState {
  sessionId: string | null;
  isRunning: boolean;
  isManaged: boolean;
  // Windows only observes Coffee's worker; it cannot report an external count.
  externalCount: number | null;
  totalSeconds: number | null;
  // By the current clock: on macOS, a clock change moves it and a duration's end along.
  startTime: number | null;
  reason?: CaffeinationReason;
  // Unknown for sessions started before Coffee saved what they prevent.
  prevention?: SessionPrevention;
  // A session started by Coffee before it tracked ownership. Only offered for
  // an explicit user stop; it is never adopted or stopped implicitly.
  legacySession?: LegacySession;
}

export interface LegacySession {
  pid: number;
  createdAt: string;
  endsAt: number | null;
}

export interface ConditionalStopResult {
  stopped: boolean;
  state: CaffeinationState;
}

export interface ProcessIdentity {
  pid: number;
  uid: number;
  createdAt: string;
  executable: string;
}

interface ManagedSession extends ProcessIdentity {
  version: 1;
  startedAt: number;
  monotonicStartMs?: number;
  durationSeconds: number | null;
  reason?: CaffeinationReason;
  prevention?: SessionPrevention;
}

const SESSION_KEY = "caffeinationSession";
const LEGACY_CUTOFF_KEY = "legacySessionCutoff";
// Coffee before session tracking launched `/usr/bin/caffeinate -u [-dims] [-t N | -w PID]`.
// A terminal `caffeinate` is normally started by name, not by absolute path.
const LEGACY_ARGS = /^\/usr\/bin\/caffeinate -u(?: -[dims]+)?(?: -(t|w) (\d+))?$/;
const EXECUTABLE = "/usr/bin/caffeinate";
const PROCESS_QUERY_TIMEOUT_MS = 5000;
const LOCK_WAIT_MS = 5000;
const LOCK_RETRY_MS = 50;
const LOCK_HEARTBEAT_MS = 500;
// At least two seconds of polls, and few enough to finish inside LOCK_WAIT_MS.
const LOCK_SILENT_POLLS = 40;
const STOP_POLL_ATTEMPTS = 40;
const STOP_POLL_INTERVAL_MS = 25;

export function parseReason(value: unknown): CaffeinationReason | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const reason = value as Record<string, unknown>;
  if (reason.kind === "while" && typeof reason.appName === "string") {
    return { kind: "while", appName: reason.appName };
  }
  if (reason.kind === "for" && typeof reason.endsAt === "string" && Number.isFinite(Date.parse(reason.endsAt))) {
    return { kind: "for", endsAt: reason.endsAt };
  }
  if (reason.kind === "until" && typeof reason.until === "string" && Number.isFinite(Date.parse(reason.until))) {
    return { kind: "until", until: reason.until };
  }
  if (
    reason.kind === "schedule" &&
    typeof reason.day === "string" &&
    typeof reason.from === "string" &&
    typeof reason.to === "string"
  ) {
    const endsAt = reason.endsAt;
    // Schedules saved before Coffee recorded their end have no endsAt.
    const validEnd = typeof endsAt === "string" && Number.isFinite(Date.parse(endsAt));
    return { kind: "schedule", day: reason.day, from: reason.from, to: reason.to, ...(validEnd && { endsAt }) };
  }
  return undefined;
}

/** When an Until or schedule session ends, in milliseconds since the epoch. */
export function calendarEnd(reason?: CaffeinationReason): number | undefined {
  const value = reason?.kind === "until" ? reason.until : reason?.kind === "schedule" ? reason.endsAt : undefined;
  const end = value === undefined ? NaN : Date.parse(value);
  return Number.isFinite(end) ? end : undefined;
}

export function parsePrevention(value: unknown): SessionPrevention | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { display, system, systemOnAC } = value as Record<string, unknown>;
  if (typeof display !== "boolean" || typeof system !== "boolean" || typeof systemOnAC !== "boolean") return undefined;
  return { display, system, systemOnAC };
}

function preventionFromArgs(args: string[], timed: boolean): SessionPrevention {
  const flags = new Set(args.filter((arg) => /^-[dimsu]+$/.test(arg)).flatMap((arg) => [...arg.slice(1)]));
  // caffeinate asserts -i only when it's given no assertion flag at all.
  if (flags.size === 0) flags.add("i");
  return {
    // Without -t, caffeinate releases -u after 5 seconds.
    display: flags.has("d") || (timed && flags.has("u")),
    system: flags.has("i"),
    systemOnAC: flags.has("s"),
  };
}

/** Resolves "" only when the one selected PID no longer exists. */
export function runPs(args: string[], env: NodeJS.ProcessEnv, pidSelected: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "/bin/ps",
      args,
      { encoding: "utf8", env, timeout: PROCESS_QUERY_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout, stderr) => {
        // macOS ps exits 1 without output when the selected PID no longer exists, and 0 without
        // output when it can't read the process table.
        // Permission errors, timeouts and malformed output must not erase ownership.
        if (error && !(pidSelected && error.code === 1 && !stdout.trim() && !stderr.trim())) {
          reject(error);
        } else if (!error && !stdout.trim()) {
          reject(new Error(stderr.trim() || "Cannot read the macOS process table"));
        } else {
          resolve(stdout);
        }
      },
    );
  });
}

async function listProcesses(pid?: number): Promise<ProcessIdentity[]> {
  const args = pid === undefined ? ["-axww"] : ["-ww", "-p", String(pid)];
  const output = await runPs(
    [...args, "-o", "pid=,uid=,lstart=,comm="],
    { ...process.env, LC_ALL: "C", TZ: "UTC" },
    pid !== undefined,
  );
  if (!output.trim()) return [];
  const processes: ProcessIdentity[] = [];
  for (const line of output.trim().split("\n")) {
    const match = /^\s*(\d+)\s+(-?\d+)\s+(\w+\s+\w+\s+\d+\s+\d+:\d+:\d+\s+\d+)\s+(.+?)\s*$/.exec(line);
    if (!match) throw new Error("Cannot read the macOS process table");
    processes.push({
      pid: Number(match[1]),
      uid: Number(match[2]),
      createdAt: match[3].replace(/\s+/g, " "),
      executable: match[4],
    });
  }
  return processes;
}

export async function getProcessArgs(pid: number): Promise<string | undefined> {
  const output = await runPs(["-ww", "-p", String(pid), "-o", "args="], { ...process.env, LC_ALL: "C" }, true);
  return output.trim() || undefined;
}

export async function getProcessIdentity(pid: number): Promise<ProcessIdentity | undefined> {
  const processes = await listProcesses(pid);
  if (processes.some((entry) => entry.pid !== pid)) throw new Error("Unexpected process in macOS PID inspection");
  return processes[0];
}

function sessionId(session: ManagedSession): string {
  return JSON.stringify([session.pid, session.uid, session.createdAt, session.executable, session.startedAt]);
}

/** The PID of Coffee's own macOS session, read back from the ID that sessionId() builds. */
export function managedPid(state: CaffeinationState): number | undefined {
  return state.sessionId === null ? undefined : (JSON.parse(state.sessionId) as [number])[0];
}

// On macOS, libuv reads hrtime from mach_continuous_time, which counts time asleep.
function monotonicNowMs(): number {
  return Number(process.hrtime.bigint() / 1_000_000n);
}

/** How long a session has run, whatever the clock says. Undefined for one that follows the clock. */
function monotonicElapsedMs({ monotonicStartMs, reason }: ManagedSession): number | undefined {
  // Until and schedule sessions end at a time of day, and older records have no monotonic start.
  if (reason?.kind === "until" || reason?.kind === "schedule" || monotonicStartMs === undefined) return undefined;
  return monotonicNowMs() - monotonicStartMs;
}

function hasEnded(session: ManagedSession): boolean {
  if (session.durationSeconds === null) return false;
  const elapsedMs = monotonicElapsedMs(session) ?? Date.now() - session.startedAt;
  return elapsedMs >= session.durationSeconds * 1000;
}

/** How far the clock has been changed since the session started. */
function clockShiftMs(session: ManagedSession): number {
  const elapsedMs = monotonicElapsedMs(session);
  if (elapsedMs === undefined) return 0;
  // Whole seconds, so that drift between the two clocks doesn't move the end on every check.
  return Math.round((Date.now() - session.startedAt - elapsedMs) / 1000) * 1000;
}

export function sameProcess(left: ProcessIdentity, right?: ProcessIdentity): boolean {
  return Boolean(
    right &&
    left.pid === right.pid &&
    left.uid === right.uid &&
    left.createdAt === right.createdAt &&
    left.executable === right.executable,
  );
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

// Commands run in separate Raycast processes. Keep replacement and storage
// updates together so concurrent starts cannot leave an untracked Coffee child.
async function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  await mkdir(environment.supportPath, { recursive: true });
  const path = join(environment.supportPath, "caffeination.lock");
  const identity = await getProcessIdentity(process.pid);
  if (!identity) throw new Error("Cannot identify the Coffee command process");
  const token = randomUUID();
  const prepared = join(environment.supportPath, `caffeination-${token}.lock`);
  const ownerFile = `owner-${token}.json`;
  let acquired = false;
  let lastBeat: string | undefined;
  let silentPolls = 0;
  await mkdir(prepared, { mode: 0o700 });
  try {
    await writeFile(join(prepared, ownerFile), JSON.stringify(identity), { mode: 0o600 });
    const deadline = Date.now() + LOCK_WAIT_MS;
    while (!acquired) {
      if (Date.now() >= deadline) throw new Error("Another Coffee command is still updating caffeination; try again");
      try {
        // Publish a populated directory atomically. rename cannot replace an
        // existing populated lock, so no contender sees a half-written owner.
        await rename(prepared, path);
        acquired = true;
      } catch (error) {
        if (!["EEXIST", "ENOTEMPTY"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
        try {
          const files = await readdir(path);
          if (files.length === 0) {
            await rmdir(path);
            continue;
          }
          if (files.length !== 1 || !/^owner-[\w-]+\.json$/.test(files[0])) {
            throw new Error("Cannot identify the owner of Coffee's session lock");
          }
          const owner = join(path, files[0]);
          const previous = JSON.parse(await readFile(owner, "utf8")) as ProcessIdentity;
          if (!previous || !Number.isSafeInteger(previous.pid) || previous.pid <= 0) {
            throw new Error("Cannot identify the owner of Coffee's session lock");
          }
          // Commands run as workers of one long-lived Raycast process, so an
          // unloaded worker's owner still looks alive and only its heartbeat
          // stops. Count polls instead of comparing clocks: sleep freezes the
          // holder and this loop together, so it cannot look like silence.
          const beat = `${files[0]}:${(await stat(owner)).mtimeMs}`;
          silentPolls = beat === lastBeat ? silentPolls + 1 : 0;
          lastBeat = beat;
          if (silentPolls >= LOCK_SILENT_POLLS || !sameProcess(previous, await getProcessIdentity(previous.pid))) {
            // Remove only the old owner's unique file. If someone has acquired
            // a new lock in the meantime, its different owner file protects it
            // from rmdir, which refuses to delete a populated directory.
            await unlink(owner);
            await rmdir(path);
            continue;
          }
        } catch (error) {
          if (!isMissing(error) && (error as NodeJS.ErrnoException).code !== "ENOTEMPTY") throw error;
          continue;
        }
        await delay(LOCK_RETRY_MS);
      }
    }
    const owner = join(path, ownerFile);
    const heartbeat = setInterval(() => {
      const now = new Date();
      utimes(owner, now, now).catch(() => undefined);
    }, LOCK_HEARTBEAT_MS);
    try {
      return await operation();
    } finally {
      clearInterval(heartbeat);
    }
  } finally {
    if (acquired) {
      await unlink(join(path, ownerFile)).catch((error) => {
        if (!isMissing(error)) throw error;
      });
      await rmdir(path).catch((error) => {
        if (!isMissing(error) && (error as NodeJS.ErrnoException).code !== "ENOTEMPTY") throw error;
      });
    } else {
      await rm(prepared, { recursive: true, force: true });
    }
  }
}

async function readSession(processes?: ProcessIdentity[]): Promise<ManagedSession | undefined> {
  const raw = await LocalStorage.getItem<string>(SESSION_KEY);
  if (!raw) return undefined;
  let session: ManagedSession | undefined;
  try {
    const value = JSON.parse(raw) as ManagedSession;
    if (
      value.version === 1 &&
      Number.isSafeInteger(value.pid) &&
      value.pid > 0 &&
      value.uid === process.getuid?.() &&
      value.executable === EXECUTABLE &&
      typeof value.createdAt === "string" &&
      Number.isFinite(value.startedAt) &&
      (value.monotonicStartMs === undefined || Number.isFinite(value.monotonicStartMs)) &&
      (value.durationSeconds === null || (Number.isSafeInteger(value.durationSeconds) && value.durationSeconds > 0))
    )
      session = { ...value, reason: parseReason(value.reason), prevention: parsePrevention(value.prevention) };
  } catch {
    /* Older or malformed records cannot establish ownership. */
  }
  // Keep inspection outside the JSON-validation catch: unavailable inspection
  // is an error, not evidence that a saved session has ended.
  if (session) {
    const sessionPid = session.pid;
    const identity = processes ? processes.find(({ pid }) => pid === sessionPid) : await getProcessIdentity(sessionPid);
    if (!sameProcess(session, identity)) session = undefined;
  }
  if (!session) await LocalStorage.removeItem(SESSION_KEY);
  return session;
}

// The first run of this version fixes the cutoff, so only processes that were
// already running before the update can qualify as legacy Coffee sessions.
async function getLegacyCutoff(): Promise<number> {
  const saved = Number(await LocalStorage.getItem<string>(LEGACY_CUTOFF_KEY));
  if (Number.isFinite(saved) && saved > 0) return saved;
  const now = Date.now();
  await LocalStorage.setItem(LEGACY_CUTOFF_KEY, String(now));
  return now;
}

async function findLegacySession(
  processes: ProcessIdentity[],
  session?: ManagedSession,
  { strict = false } = {},
): Promise<(LegacySession & ProcessIdentity) | undefined> {
  const cutoff = await getLegacyCutoff();
  const candidates: (LegacySession & ProcessIdentity)[] = [];
  for (const entry of processes) {
    if (entry.executable !== EXECUTABLE || entry.uid !== process.getuid?.() || entry.pid === session?.pid) continue;
    const startedAt = Date.parse(`${entry.createdAt} UTC`);
    if (!Number.isFinite(startedAt) || startedAt >= cutoff) continue;
    // An unreadable candidate could be Coffee's, so no other candidate is unambiguous.
    const args = await getProcessArgs(entry.pid).catch((error) => {
      if (strict) throw error;
      return null;
    });
    if (args === null) return undefined;
    const match = LEGACY_ARGS.exec(args ?? "");
    if (!match) continue;
    const endsAt = match[1] === "t" ? startedAt + Number(match[2]) * 1000 : null;
    candidates.push({ ...entry, endsAt });
  }
  // Two matching processes mean at least one is not Coffee's; offer neither.
  return candidates.length === 1 ? candidates[0] : undefined;
}

function describeState(
  session: ManagedSession | undefined,
  externalCount: number | null,
  legacySession?: LegacySession,
): CaffeinationState {
  const shiftMs = session ? clockShiftMs(session) : 0;
  const reason = session?.reason;
  return {
    sessionId: session ? sessionId(session) : null,
    isRunning: Boolean(session) || Boolean(externalCount),
    isManaged: Boolean(session),
    externalCount,
    totalSeconds: session?.durationSeconds ?? null,
    startTime: session ? session.startedAt + shiftMs : null,
    reason:
      reason?.kind === "for" && shiftMs !== 0
        ? { ...reason, endsAt: new Date(Date.parse(reason.endsAt) + shiftMs).toISOString() }
        : reason,
    prevention: session?.prevention,
    ...(legacySession && { legacySession }),
  };
}

async function readState(): Promise<CaffeinationState> {
  const processes = await listProcesses();
  const session = await readSession(processes);
  // caffeinate's -t timer doesn't count time asleep, so it can outlive the session's end.
  if (session && hasEnded(session)) {
    await stopSession(hasEnded);
    return readState();
  }
  const legacy = await findLegacySession(processes, session);
  const externalCount = processes.filter(
    ({ executable, pid }) => (executable === EXECUTABLE || executable === "caffeinate") && pid !== session?.pid,
  ).length;
  return describeState(
    session,
    externalCount,
    legacy && { pid: legacy.pid, createdAt: legacy.createdAt, endsAt: legacy.endsAt },
  );
}

/** Reads the state after an operation that already happened, so a failed read can't make it look failed. */
export async function stateAfter(
  read: () => Promise<CaffeinationState>,
  fallback = describeState(undefined, null),
): Promise<CaffeinationState> {
  try {
    return await read();
  } catch (error) {
    console.error("Cannot read Coffee's state:", error);
    return fallback;
  }
}

export async function conditionalStopResult(
  stopped: boolean,
  read: () => Promise<CaffeinationState>,
): Promise<ConditionalStopResult> {
  return { stopped, state: stopped ? await stateAfter(read) : await read() };
}

async function stopSession(matches: (session: ManagedSession) => boolean = () => true): Promise<boolean> {
  const session = await readSession();
  if (!session || !matches(session)) return false;
  let stopped = false;
  // Recheck immediately before signalling; neither a cached PID nor a matching
  // process name is sufficient to stop someone else's inhibitor.
  if (sameProcess(session, await getProcessIdentity(session.pid))) {
    // The clock can change during that inspection.
    if (!matches(session)) return false;
    try {
      process.kill(session.pid, "SIGTERM");
      stopped = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
    for (let attempt = 0; attempt < STOP_POLL_ATTEMPTS; attempt++) {
      if (!sameProcess(session, await getProcessIdentity(session.pid))) break;
      if (attempt === STOP_POLL_ATTEMPTS - 1) throw new Error("Coffee's caffeinate process did not stop");
      await delay(STOP_POLL_INTERVAL_MS);
    }
  }
  await LocalStorage.removeItem(SESSION_KEY);
  return stopped;
}

export function getMacCaffeinationState(): Promise<CaffeinationState> {
  return withSessionLock(readState);
}

export function stopMacCaffeinate(): Promise<CaffeinationState> {
  return withSessionLock(async () => {
    await stopSession();
    return stateAfter(readState);
  });
}

/** Stop the pre-update Coffee session the user selected, if it is still the same process. */
export function stopMacLegacyCaffeinate(expected: LegacySession): Promise<CaffeinationState> {
  return withSessionLock(async () => {
    const processes = await listProcesses();
    const session = await readSession(processes);
    // A failed inspection must not read as the session having ended.
    const legacy = await findLegacySession(processes, session, { strict: true });
    if (!legacy || legacy.pid !== expected.pid || legacy.createdAt !== expected.createdAt) {
      throw new Error("The previous Coffee session is no longer running");
    }
    if (!sameProcess(legacy, await getProcessIdentity(legacy.pid))) {
      throw new Error("The previous Coffee session is no longer running");
    }
    try {
      process.kill(legacy.pid, "SIGTERM");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
    for (let attempt = 0; attempt < STOP_POLL_ATTEMPTS; attempt++) {
      if (!sameProcess(legacy, await getProcessIdentity(legacy.pid))) break;
      if (attempt === STOP_POLL_ATTEMPTS - 1) throw new Error("The previous Coffee session did not stop");
      await delay(STOP_POLL_INTERVAL_MS);
    }
    return stateAfter(readState, describeState(session, null));
  });
}

/** Stop Coffee's session only if it is still the one with this ID, whatever started it. */
export function stopMacCaffeinateSession(expectedSessionId: string): Promise<ConditionalStopResult> {
  return withSessionLock(async () =>
    conditionalStopResult(await stopSession((session) => sessionId(session) === expectedSessionId), readState),
  );
}

export function withMacSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  return withSessionLock(operation);
}

export function stopMacCaffeinateIfMatches(expectedSessionId: string): Promise<ConditionalStopResult> {
  return withSessionLock(async () =>
    conditionalStopResult(
      await stopSession((session) => sessionId(session) === expectedSessionId && session.reason?.kind === "schedule"),
      readState,
    ),
  );
}

/** Returns undefined if `onlyIfStopped` is set and Coffee already has a session. */
export async function startMacCaffeinate(
  args: string[],
  reason?: CaffeinationReason,
  options?: { allowScreenSaver?: boolean; allowDisplaySleepWhenLocked?: boolean; onlyIfStopped?: boolean },
): Promise<CaffeinationState | undefined> {
  const timeout = parseCaffeinateTimeout(args);
  const end = timeout === null ? undefined : calendarEnd(reason);
  return withSessionLock(async () => {
    if (options?.onlyIfStopped) {
      const running = await readSession();
      if (running && !hasEnded(running)) return undefined;
    }
    await stopSession();
    const startedAt = Date.now();
    let launchArgs = args;
    let durationSeconds = timeout;
    if (end !== undefined) {
      // Waiting for the lock and the previous session delays the start, so time -t from the end only now.
      // caffeinate treats -t 0 as no limit, so an end that has just passed still gets a second.
      durationSeconds = Math.max(1, Math.ceil((end - startedAt) / 1000));
      launchArgs = args.map((arg, index) => (args[index - 1] === "-t" ? String(durationSeconds) : arg));
    }
    const monotonicStartMs = monotonicNowMs();
    const child = spawn(EXECUTABLE, launchArgs, { detached: true, stdio: "ignore" });
    await new Promise<void>((resolve, reject) => {
      child.once("error", reject);
      child.once("spawn", resolve);
    });
    let session: ManagedSession;
    try {
      const identity = child.pid === undefined ? undefined : await getProcessIdentity(child.pid);
      if (!identity || identity.executable !== EXECUTABLE || identity.uid !== process.getuid?.()) {
        throw new Error("Cannot identify Coffee's caffeinate process");
      }
      session = {
        ...identity,
        version: 1,
        startedAt,
        monotonicStartMs,
        durationSeconds,
        reason,
        prevention: preventionFromArgs(args, durationSeconds !== null),
      };
      await LocalStorage.setItem(SESSION_KEY, JSON.stringify(session));
      child.unref();
    } catch (error) {
      // This child is still attached to this command and has not been reaped;
      // roll it back if we cannot persist a verifiable ownership record.
      child.kill("SIGTERM");
      await LocalStorage.removeItem(SESSION_KEY);
      throw error;
    }
    if (options?.allowScreenSaver) startScreenSaverWatcher(session);
    if (options?.allowDisplaySleepWhenLocked) startDisplaySleepWatcher(session);
    return stateAfter(readState, describeState(session, null));
  });
}
