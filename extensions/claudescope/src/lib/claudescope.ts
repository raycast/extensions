import { Cache, getPreferenceValues } from "@raycast/api";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { MachineProject, syncedMachineLabel } from "./machines";

const execFileAsync = promisify(execFile);

export const MINIMUM_CLAUDESCOPE_VERSION = "0.17.0";
export const MINIMUM_LIVE_CLAUDESCOPE_VERSION = "0.27.0";
const COMMAND_TIMEOUT_MS = 30_000;
const DISCOVERY_TIMEOUT_MS = 5_000;
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
const MACOS_SYSTEM_PATHS = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"];

export interface SearchHit {
  sessionId: string;
  projectId: string;
  projectDisplayName: string;
  title: string;
  snippet: string;
  score: number;
  messageUuid: string;
  role: string;
  /** All matching messages of the session. Absent before ClaudeScope 0.36.0. */
  matchCount?: number;
  /** The machine of a synced session. Absent for a session of this Mac. */
  syncedFrom?: string;
}

export interface SearchResponse {
  sessions: SearchHit[];
}

export interface SessionMeta {
  id: string;
  projectId: string;
  projectDisplayName: string;
  title: string;
  startedAt: string;
  endedAt: string;
  messageCount: number;
  totalTokens: number;
  totalCostUsd: number;
  connectorId: string;
  /** The machine of a synced session. Absent for a session of this Mac. */
  syncedFrom?: string;
}

export type LiveState = "idle" | "working" | "tool" | "subagents" | "ended" | "unknown";

export interface LiveOpenTool {
  name: string;
  input: unknown;
  sinceMs?: number;
}

export interface LiveRun {
  agentId: string;
  agentType: string;
  description: string;
  active: boolean;
  state: LiveState;
  openTool?: LiveOpenTool;
  lastItemMs?: number;
  parentAgentId?: string;
}

export interface LiveSessionMeta extends SessionMeta {
  models: string[];
  gitBranch?: string;
  contextTokens?: number;
  contextWindow?: number;
  compactionCount?: number;
}

export interface LiveSession {
  meta: LiveSessionMeta;
  state: LiveState;
  lastWriteMs: number;
  stateSinceMs?: number;
  openTool?: LiveOpenTool;
  subagents: { running: number; done: number };
  /** "none": the agent records no usage; "session-level": usage lands at session end. */
  usageGranularity: string;
  lastText?: string;
  runs: LiveRun[];
  toolErrors?: number;
}

export interface LiveFinished {
  meta: LiveSessionMeta;
  lastWriteMs: number;
  usageGranularity: string;
}

export interface LiveResponse {
  windowMinutes: number;
  sessions: LiveSession[];
  truncated: number;
  finished: LiveFinished[];
}

export type ClaudeScopeErrorKind =
  "missing" | "incompatible" | "not-running" | "not-responding" | "indexing" | "invalid-output" | "command";

/** Actionable error exposed to the command views instead of raw subprocess details. */
export class ClaudeScopeError extends Error {
  constructor(
    readonly kind: ClaudeScopeErrorKind,
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = "ClaudeScopeError";
  }
}

interface InstalledClaudeScope {
  executable: string;
  version: string;
}

interface PreferencePromise<T> {
  preference: string;
  promise: Promise<T>;
}

let executableCache: PreferencePromise<string> | undefined;
let installedClaudeScopeCache: PreferencePromise<InstalledClaudeScope> | undefined;
let projectsCache: PreferencePromise<ProjectPayload[]> | undefined;

function executablePreference(): string {
  return getPreferenceValues<Preferences>().executablePath?.trim() ?? "";
}

function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  return path;
}

async function validatedExecutable(path: string): Promise<string | undefined> {
  const expanded = expandHome(path.trim());
  if (!expanded || !isAbsolute(expanded)) return undefined;
  try {
    const info = await stat(expanded);
    if (!info.isFile()) return undefined;
    await access(expanded, constants.X_OK);
    return expanded;
  } catch {
    return undefined;
  }
}

function discoveryCandidates(): string[] {
  const home = homedir();
  const user = process.env.USER;
  return [
    "/opt/homebrew/bin/claudescope",
    "/usr/local/bin/claudescope",
    join(home, ".local", "bin", "claudescope"),
    join(home, ".npm-global", "bin", "claudescope"),
    join(home, ".nix-profile", "bin", "claudescope"),
    ...(user ? [`/etc/profiles/per-user/${user}/bin/claudescope`] : []),
    "/run/current-system/sw/bin/claudescope",
  ];
}

const LOGIN_PATH_MARKER = "CLAUDESCOPE_LOGIN_PATH=";

interface LoginShellResult {
  executable?: string;
  path?: string;
}

const LOGIN_SHELL_CACHE_KEY = "login-shell";
const LOGIN_SHELL_CACHE_MS = 60 * 60_000;
// Its own namespace: two Cache instances on one directory overwrite each other's index,
// and the hooks of @raycast/utils already have one on the default directory.
const storage = new Cache({ namespace: "login-shell" });

let loginShellPathCache: Promise<string | undefined> | undefined;

async function storedLoginShell(): Promise<LoginShellResult | undefined> {
  const stored = storage.get(LOGIN_SHELL_CACHE_KEY);
  if (!stored) return undefined;
  try {
    const { executable, path, savedAt } = JSON.parse(stored) as LoginShellResult & { savedAt: number };
    if (!(Date.now() - savedAt < LOGIN_SHELL_CACHE_MS)) return undefined;
    if (executable && !(await validatedExecutable(executable))) return undefined;
    return { executable, path };
  } catch {
    return undefined;
  }
}

/** For a failure that a newer PATH or installation can solve. */
function forgetLoginShell(): void {
  storage.remove(LOGIN_SHELL_CACHE_KEY);
}

let reusesLoginShell = false;

/** For the menu bar: it is a new process twice a minute and on every click, and a
 * login shell can take seconds to start. Other commands always ask the shell again. */
export function reuseLoginShell(): void {
  reusesLoginShell = true;
}

async function loginShell(): Promise<LoginShellResult> {
  if (reusesLoginShell) {
    const stored = await storedLoginShell();
    if (stored) return stored;
  }
  const result = await queryLoginShell();
  if (result.path) storage.set(LOGIN_SHELL_CACHE_KEY, JSON.stringify({ ...result, savedAt: Date.now() }));
  return result;
}

/** Ask the login shell for the executable and its PATH using a constant
 * command. User input never enters the shell string; all ClaudeScope calls use
 * argv execution. */
async function queryLoginShell(): Promise<LoginShellResult> {
  const requestedShell = process.env.SHELL ?? "/bin/zsh";
  const shell = (await validatedExecutable(requestedShell)) ?? "/bin/zsh";
  try {
    const { stdout } = await execFileAsync(
      shell,
      ["-lic", `printf '%s\\n' "${LOGIN_PATH_MARKER}$PATH"; command -v claudescope; true`],
      {
        encoding: "utf8",
        timeout: DISCOVERY_TIMEOUT_MS,
        maxBuffer: 16 * 1024,
        env: process.env,
      },
    );
    const lines = stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .reverse();
    const path = lines.find((line) => line.startsWith(LOGIN_PATH_MARKER))?.slice(LOGIN_PATH_MARKER.length);
    for (const line of lines) {
      const executable = await validatedExecutable(line);
      if (executable) return { executable, path };
    }
    return { path };
  } catch {
    // Known installation paths below still cover non-interactive shell setups.
    return {};
  }
}

async function discoverFromLoginShell(): Promise<string | undefined> {
  const { executable, path } = await loginShell();
  if (path) loginShellPathCache = Promise.resolve(path);
  return executable;
}

function loginShellPath(): Promise<string | undefined> {
  loginShellPathCache ??= loginShell().then((result) => result.path);
  return loginShellPathCache;
}

/** Resolve the binary once per command process. An explicit preference always
 * wins, including when it is invalid, so a typo is never silently ignored. */
export async function resolveClaudeScopeExecutable(): Promise<string> {
  const preference = executablePreference();
  if (!executableCache || executableCache.preference !== preference) {
    const pending = (async () => {
      if (preference) {
        const executable = await validatedExecutable(preference);
        if (executable) return executable;
        throw new ClaudeScopeError(
          "missing",
          "The configured ClaudeScope executable is not usable.",
          "Choose an existing executable file in ClaudeScope extension preferences.",
        );
      }

      const shellExecutable = await discoverFromLoginShell();
      if (shellExecutable) return shellExecutable;
      for (const candidate of discoveryCandidates()) {
        const executable = await validatedExecutable(candidate);
        if (executable) return executable;
      }

      forgetLoginShell();
      throw new ClaudeScopeError(
        "missing",
        "ClaudeScope is not installed or could not be found.",
        "Install with npm (Node.js 22.12+), Homebrew, or Nix. See ClaudeScope Quick start.",
      );
    })();
    const cache = { preference, promise: pending };
    executableCache = cache;
    // Retry must observe a newly installed or corrected executable. Keep a
    // successful resolution cached only while its preference is unchanged.
    void pending.catch(() => {
      if (executableCache === cache) executableCache = undefined;
    });
  }
  return executableCache.promise;
}

interface ParsedVersion {
  core: [number, number, number];
  prerelease: string[];
}

function parseVersion(version: string): ParsedVersion | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(version.trim());
  if (!match) return undefined;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4]?.split(".") ?? [],
  };
}

function comparePrerelease(actual: string[], required: string[]): number {
  if (actual.length === 0 || required.length === 0) {
    return actual.length === required.length ? 0 : actual.length === 0 ? 1 : -1;
  }
  const length = Math.max(actual.length, required.length);
  for (let index = 0; index < length; index += 1) {
    const left = actual[index];
    const right = required[index];
    if (left === undefined || right === undefined) return left === right ? 0 : left === undefined ? -1 : 1;
    if (left === right) continue;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) return Number(left) > Number(right) ? 1 : -1;
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return left > right ? 1 : -1;
  }
  return 0;
}

function isAtLeast(version: string, minimum: string): boolean {
  const actual = parseVersion(version);
  const required = parseVersion(minimum);
  if (!actual || !required) return false;
  for (let index = 0; index < actual.core.length; index += 1) {
    if (actual.core[index] !== required.core[index]) return actual.core[index] > required.core[index];
  }
  return comparePrerelease(actual.prerelease, required.prerelease) >= 0;
}

function subprocessDetail(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const value = error as Error & { stderr?: string; stdout?: string };
  return (value.stderr || value.stdout || value.message).trim();
}

function normalizedCommandError(error: unknown): ClaudeScopeError {
  if (error instanceof ClaudeScopeError) return error;
  const detail = subprocessDetail(error);
  // Commands that never start the daemon (`live`) exit with code 3 when it is down.
  const exitCode = error instanceof Error ? (error as Error & { code?: unknown }).code : undefined;
  if (exitCode === 3 || /claudescope is not running/i.test(detail)) {
    return new ClaudeScopeError(
      "not-running",
      "ClaudeScope is not running.",
      "Start it from this command, or run claudescope start.",
    );
  }
  // Exit 4 is a daemon that is alive but not answering. It must not read as
  // "not running": offering Start there would terminate a daemon that is only busy.
  if (exitCode === 4 || /claudescope is not responding/i.test(detail)) {
    return new ClaudeScopeError(
      "not-responding",
      "ClaudeScope is not responding.",
      "It may be busy. This view keeps retrying; if it stays this way, run claudescope restart.",
    );
  }
  if (/503|index(?:er|ing| is not ready)/i.test(detail)) {
    return new ClaudeScopeError(
      "indexing",
      "ClaudeScope is still indexing transcript history.",
      "Wait a moment, then retry this command.",
    );
  }
  return new ClaudeScopeError(
    "command",
    "ClaudeScope could not complete the request.",
    detail || "Run claudescope status and inspect claudescope logs.",
  );
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === "AbortError" || (error as Error & { code?: string }).code === "ABORT_ERR")
  );
}

async function execute(executable: string, args: string[], signal?: AbortSignal): Promise<string> {
  try {
    // Raycast's PATH may omit both a version manager's Node binary and standard
    // macOS tools such as `/usr/bin/open`, which `claudescope open` launches.
    const path = [dirname(executable), await loginShellPath(), ...MACOS_SYSTEM_PATHS, process.env.PATH]
      .filter(Boolean)
      .join(delimiter);
    const { stdout } = await execFileAsync(executable, args, {
      encoding: "utf8",
      timeout: COMMAND_TIMEOUT_MS,
      maxBuffer: MAX_OUTPUT_BYTES,
      signal,
      env: { ...process.env, PATH: path, NO_COLOR: "1" },
    });
    return stdout.trim();
  } catch (error) {
    if (isAbortError(error)) throw error;
    const failure = normalizedCommandError(error);
    // The stored PATH can name a version manager's directory that is gone by now.
    if (failure.kind === "command") forgetLoginShell();
    throw failure;
  }
}

/** Resolve the executable and its version once per preference, so every
 * command can compare it against its own minimum without re-running `version`. */
function installedClaudeScope(): PreferencePromise<InstalledClaudeScope> {
  const preference = executablePreference();
  if (!installedClaudeScopeCache || installedClaudeScopeCache.preference !== preference) {
    const pending = (async () => {
      const executable = await resolveClaudeScopeExecutable();
      const version = await execute(executable, ["version"]);
      return { executable, version };
    })();
    const cache = { preference, promise: pending };
    installedClaudeScopeCache = cache;
    void pending.catch(() => {
      if (installedClaudeScopeCache === cache) installedClaudeScopeCache = undefined;
    });
  }
  return installedClaudeScopeCache;
}

async function compatibleExecutable(minimum: string): Promise<string> {
  const cache = installedClaudeScope();
  const { executable, version } = await cache.promise;
  if (!isAtLeast(version, minimum)) {
    // A failed version check may become valid after `claudescope update`, so a
    // later Retry must run it again. The check itself is not cancellable.
    if (installedClaudeScopeCache === cache) installedClaudeScopeCache = undefined;
    forgetLoginShell();
    throw new ClaudeScopeError(
      "incompatible",
      `ClaudeScope ${minimum} or later is required.`,
      version ? `Installed version: ${version}. Run claudescope update.` : "Run claudescope update.",
    );
  }
  return executable;
}

/** Execute a ClaudeScope command directly with argv elements (never a shell). */
export async function runClaudeScope(
  args: string[],
  signal?: AbortSignal,
  minimumVersion = MINIMUM_CLAUDESCOPE_VERSION,
): Promise<string> {
  const executable = await compatibleExecutable(minimumVersion);
  return execute(executable, args, signal);
}

function parseJson(output: string): unknown {
  try {
    return JSON.parse(output) as unknown;
  } catch {
    throw new ClaudeScopeError(
      "invalid-output",
      "ClaudeScope returned data this extension could not read.",
      "Update ClaudeScope and retry. If it continues, report the CLI output format as incompatible.",
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

interface MachinePayload {
  machineId?: string;
  machineName?: string;
}

function hasMachine(value: Record<string, unknown>): boolean {
  return isOptional(value.machineId, isString) && isOptional(value.machineName, isString);
}

type SearchHitPayload = Omit<SearchHit, "projectDisplayName" | "syncedFrom"> & MachinePayload;

function isSearchHit(value: unknown): value is SearchHitPayload {
  if (!isRecord(value)) return false;
  return (
    isNonBlankString(value.sessionId) &&
    typeof value.projectId === "string" &&
    typeof value.title === "string" &&
    typeof value.snippet === "string" &&
    typeof value.score === "number" &&
    isNonBlankString(value.messageUuid) &&
    typeof value.role === "string" &&
    isOptional(value.matchCount, isNumber) &&
    hasMachine(value)
  );
}

interface ProjectPayload extends MachineProject {
  id: string;
  displayName: string;
}

function isProjectSource(value: unknown): boolean {
  return isRecord(value) && isString(value.machineId) && typeof value.isLocal === "boolean";
}

function isProjectMeta(value: unknown): value is ProjectPayload {
  return (
    isRecord(value) &&
    isNonBlankString(value.id) &&
    isNonBlankString(value.displayName) &&
    (value.sources === undefined || (Array.isArray(value.sources) && value.sources.every(isProjectSource)))
  );
}

/** The projects hold the names ClaudeScope shows and tell which machine is this Mac. */
async function listProjects(): Promise<ProjectPayload[]> {
  const preference = executablePreference();
  if (!projectsCache || projectsCache.preference !== preference) {
    const pending = (async () => {
      const output = await runClaudeScope(["projects", "--json"]);
      const parsed = parseJson(output);
      if (!Array.isArray(parsed) || !parsed.every(isProjectMeta)) {
        throw new ClaudeScopeError(
          "invalid-output",
          "ClaudeScope returned unexpected project metadata.",
          "Update ClaudeScope and retry.",
        );
      }
      return parsed;
    })();
    const cache = { preference, promise: pending };
    projectsCache = cache;
    void pending.catch(() => {
      if (projectsCache === cache) projectsCache = undefined;
    });
  }
  return projectsCache.promise;
}

function isSessionMeta(value: unknown): value is Omit<SessionMeta, "syncedFrom"> & MachinePayload {
  if (!isRecord(value)) return false;
  return (
    isNonBlankString(value.id) &&
    typeof value.projectId === "string" &&
    typeof value.projectDisplayName === "string" &&
    typeof value.title === "string" &&
    typeof value.startedAt === "string" &&
    typeof value.endedAt === "string" &&
    typeof value.messageCount === "number" &&
    typeof value.totalTokens === "number" &&
    typeof value.totalCostUsd === "number" &&
    typeof value.connectorId === "string" &&
    hasMachine(value)
  );
}

export async function searchTranscripts(query: string, signal?: AbortSignal): Promise<SearchHit[]> {
  const output = await runClaudeScope(
    ["search", "--scope", "sessions", "--limit", "30", "--json", "--", query.slice(0, 300)],
    signal,
  );
  const parsed = parseJson(output);
  if (!isRecord(parsed) || !Array.isArray(parsed.sessions) || !parsed.sessions.every(isSearchHit)) {
    throw new ClaudeScopeError(
      "invalid-output",
      "ClaudeScope returned an unexpected search response.",
      "Update ClaudeScope and retry.",
    );
  }
  const projects = await listProjects().catch((): ProjectPayload[] => []);
  const projectNames = new Map(projects.map((project) => [project.id, project.displayName]));
  return parsed.sessions.slice(0, 30).map((hit) => ({
    ...hit,
    projectDisplayName: projectNames.get(hit.projectId) ?? hit.projectId,
    syncedFrom: syncedMachineLabel(hit, projects),
  }));
}

export async function listRecentSessions(signal?: AbortSignal): Promise<SessionMeta[]> {
  const output = await runClaudeScope(["sessions", "--sort", "recent", "--limit", "75", "--json"], signal);
  const parsed = parseJson(output);
  if (!Array.isArray(parsed) || !parsed.every(isSessionMeta)) {
    throw new ClaudeScopeError(
      "invalid-output",
      "ClaudeScope returned an unexpected sessions response.",
      "Update ClaudeScope and retry.",
    );
  }
  // Not in parallel: each call starts the daemon when it is stopped, and two of them would start two.
  const projects = parsed.some((session) => session.machineId)
    ? await listProjects().catch((): ProjectPayload[] => [])
    : [];
  return parsed.slice(0, 75).map((session) => ({ ...session, syncedFrom: syncedMachineLabel(session, projects) }));
}

const LIVE_STATES: readonly string[] = ["idle", "working", "tool", "subagents", "ended", "unknown"];

type WithRawState<T> = Omit<T, "state"> & { state: string };
type LiveSessionPayload = Omit<WithRawState<LiveSession>, "runs"> & { runs: WithRawState<LiveRun>[] };
type LiveResponsePayload = Omit<LiveResponse, "sessions"> & { sessions: LiveSessionPayload[] };

function isOptional<T>(value: unknown, guard: (value: unknown) => value is T): boolean {
  return value === undefined || guard(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isLiveSessionMeta(value: unknown): value is LiveSessionMeta {
  if (!isRecord(value)) return false;
  return (
    isSessionMeta(value) &&
    Array.isArray(value.models) &&
    value.models.every(isString) &&
    isOptional(value.gitBranch, isString) &&
    isOptional(value.contextTokens, isNumber) &&
    isOptional(value.contextWindow, isNumber) &&
    isOptional(value.compactionCount, isNumber)
  );
}

function isLiveOpenTool(value: unknown): value is LiveOpenTool {
  return isRecord(value) && isString(value.name) && isOptional(value.sinceMs, isNumber);
}

function isLiveRun(value: unknown): value is WithRawState<LiveRun> {
  if (!isRecord(value)) return false;
  return (
    isString(value.agentId) &&
    isString(value.agentType) &&
    isString(value.description) &&
    typeof value.active === "boolean" &&
    isString(value.state) &&
    isOptional(value.openTool, isLiveOpenTool) &&
    isOptional(value.lastItemMs, isNumber)
  );
}

function isLiveSession(value: unknown): value is LiveSessionPayload {
  if (!isRecord(value) || !isRecord(value.subagents)) return false;
  return (
    isLiveSessionMeta(value.meta) &&
    isString(value.state) &&
    isNumber(value.lastWriteMs) &&
    isOptional(value.stateSinceMs, isNumber) &&
    isOptional(value.openTool, isLiveOpenTool) &&
    isNumber(value.subagents.running) &&
    isNumber(value.subagents.done) &&
    isString(value.usageGranularity) &&
    isOptional(value.lastText, isString) &&
    Array.isArray(value.runs) &&
    value.runs.every(isLiveRun) &&
    isOptional(value.toolErrors, isNumber)
  );
}

function isLiveFinished(value: unknown): value is LiveFinished {
  return (
    isRecord(value) && isLiveSessionMeta(value.meta) && isNumber(value.lastWriteMs) && isString(value.usageGranularity)
  );
}

function isLiveResponse(value: unknown): value is LiveResponsePayload {
  return (
    isRecord(value) &&
    isNumber(value.windowMinutes) &&
    isNumber(value.truncated) &&
    Array.isArray(value.sessions) &&
    value.sessions.every(isLiveSession) &&
    Array.isArray(value.finished) &&
    value.finished.every(isLiveFinished)
  );
}

// A state added by a newer ClaudeScope must not reject the whole response.
function knownLiveState(state: string): LiveState {
  return LIVE_STATES.includes(state) ? (state as LiveState) : "unknown";
}

/** List sessions written to in the last 15 minutes. Never starts the daemon. */
export async function listLiveSessions(signal?: AbortSignal, full = true): Promise<LiveResponse> {
  const output = await runClaudeScope(
    ["live", "--window", "15", ...(full ? ["--full"] : []), "--json"],
    signal,
    MINIMUM_LIVE_CLAUDESCOPE_VERSION,
  );
  const parsed = parseJson(output);
  if (!isLiveResponse(parsed)) {
    throw new ClaudeScopeError(
      "invalid-output",
      "ClaudeScope returned an unexpected live sessions response.",
      "Update ClaudeScope and retry.",
    );
  }
  return {
    ...parsed,
    sessions: parsed.sessions.map((session) => ({
      ...session,
      state: knownLiveState(session.state),
      runs: session.runs.map((run) => ({ ...run, state: knownLiveState(run.state) })),
    })),
  };
}

/** Start the daemon without opening the browser; resolves once it is healthy. */
export function startClaudeScope(): Promise<string> {
  return runClaudeScope(["start", "--no-open"], undefined, MINIMUM_LIVE_CLAUDESCOPE_VERSION);
}

export function openClaudeScope(sessionId?: string, messageUuid?: string): Promise<string> {
  if (sessionId !== undefined && !isNonBlankString(sessionId)) {
    throw new ClaudeScopeError("invalid-output", "ClaudeScope returned an empty session ID.");
  }
  if (messageUuid !== undefined && !isNonBlankString(messageUuid)) {
    throw new ClaudeScopeError("invalid-output", "ClaudeScope returned an empty message ID.");
  }
  if (messageUuid !== undefined && sessionId === undefined) {
    throw new ClaudeScopeError("invalid-output", "ClaudeScope returned a message without a session ID.");
  }
  const args = ["open"];
  if (sessionId) args.push("--session", sessionId);
  if (messageUuid) args.push("--around", messageUuid);
  return runClaudeScope(args);
}
