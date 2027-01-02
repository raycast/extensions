import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { delimiter, join } from "node:path";
import { homedir } from "node:os";
import { execFile } from "node:child_process";
import { getHerdrPreferences } from "./preferences";
import { resolveSession, resolveStoredSession } from "./session-selection";
import { aggregateSnapshots, localTarget, machineTarget, type AggregateSnapshot } from "./aggregate";
import type { HerdrMachine, HerdrSession, HerdrSnapshot, HerdrTarget, PaneInfo } from "./types";

export interface RunOptions {
  timeout?: number;
  session?: string;
  signal?: AbortSignal;
  /** Run against the local Herdr install even when a saved machine is selected. */
  local?: boolean;
  /** Run against a specific local session or saved machine target. */
  target?: HerdrTarget;
}

interface CliEnvelope<T> {
  id?: string;
  result?: T;
  error?: { code?: string; message?: string };
}

let resolvedBinary: string | undefined;

export class HerdrError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly detail?: string,
    readonly session?: string,
  ) {
    super(message);
    this.name = "HerdrError";
  }
}

async function isExecutable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function expandHomePrefix(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  if (path.startsWith("$HOME/")) return join(homedir(), path.slice("$HOME/".length));
  return path;
}

export async function resolveHerdrBinary(): Promise<string> {
  const preference = getHerdrPreferences().herdrPath?.trim();
  const configured = preference ? expandHomePrefix(preference) : preference;
  if (configured) {
    if (await isExecutable(configured)) return configured;
    throw new HerdrError(
      "The configured Herdr binary is not executable",
      "binary_not_found",
      `Check the Herdr Binary preference: ${configured}`,
    );
  }
  if (resolvedBinary && (await isExecutable(resolvedBinary))) return resolvedBinary;

  const candidates = [
    ...(process.env.PATH || "")
      .split(delimiter)
      .filter(Boolean)
      .map((directory) => join(directory, "herdr")),
    join(homedir(), ".local", "bin", "herdr"),
    "/opt/homebrew/bin/herdr",
    "/usr/local/bin/herdr",
    "/usr/bin/herdr",
  ];
  for (const candidate of [...new Set(candidates)]) {
    if (await isExecutable(candidate)) {
      resolvedBinary = candidate;
      return candidate;
    }
  }
  throw new HerdrError(
    "Herdr is not installed or could not be found",
    "binary_not_found",
    "Install it with `brew install herdr`, or set the Herdr Binary preference.",
  );
}

// Only stderr is scanned. `pane read` returns raw terminal text on stdout that
// could itself be JSON with a top-level `error` key.
function extractCliError(stderr: string): HerdrError | undefined {
  const candidate = stderr.trim();
  if (!candidate) return undefined;
  try {
    const parsed = JSON.parse(candidate) as CliEnvelope<unknown>;
    if (parsed.error) {
      return new HerdrError(parsed.error.message || "Herdr command failed", parsed.error.code, candidate);
    }
  } catch {
    // The CLI also returns human-readable errors. They are handled by the caller.
  }
  return undefined;
}

// Read commands never start a server. Herdr 0.9 answers a Stopped session with
// a `server_not_running` error envelope; older versions print the raw refused
// connection, and only that text counts there, since a missing socket path
// (NotFound) meant the session did not exist. Herdr 0.9 reports both cases
// alike, so the Stopped views check `session list` before offering to start.
const STOPPED_SESSION_CODE = "server_not_running";

function isStoppedSessionStderr(stderr: string): boolean {
  return /ConnectionRefused|Connection refused/.test(stderr);
}

function stoppedSessionError(session: string, detail: string): HerdrError {
  return new HerdrError(`Herdr session “${session}” is stopped`, "session_not_running", detail, session);
}

/** The saved Herdr machine selected in preferences, or undefined for Local. */
export function selectedMachine(): string | undefined {
  return getHerdrPreferences().machine?.trim() || undefined;
}

/** Human-readable target for titles and search placeholders. */
export function targetLabel(session?: string): string {
  return selectedMachine() || session || "default";
}

/** A cache-safe identity for the active target. */
export function targetId(session?: string): string {
  const machine = selectedMachine();
  return machine ? `machine:${machine}` : `session:${session || "default"}`;
}

/** Whether local-only session/install actions are available. */
export function machineMode(): boolean {
  return Boolean(selectedMachine());
}

/**
 * Global CLI args for the current target. A saved machine owns exactly one
 * remote session, so --machine replaces --session rather than combining with
 * it. Local commands retain the explicit session guard against HERDR_SESSION
 * leaking into Raycast's environment.
 */
export function targetArgs(session: string, local = false, target?: HerdrTarget): string[] {
  if (target?.kind === "machine") return ["--machine", target.machineId];
  if (target?.kind === "local") return target.session ? ["--session", target.session] : [];
  const machine = local ? undefined : selectedMachine();
  if (machine) return ["--machine", machine];
  return session ? ["--session", session] : [];
}

const MACHINE_COMMAND_GROUPS = new Set(["workspace", "worktree", "tab", "pane", "notification"]);
const MACHINE_PLUGIN_COMMANDS = new Set(["enable", "disable", "list", "action", "log", "pane"]);
const MACHINE_SERVER_COMMANDS = new Set(["stop", "reload-config", "agent-manifests", "reload-agent-manifests"]);

/** Whether Herdr forwards this command to a saved machine's API. */
export function isMachineCommand(args: string[]): boolean {
  const [group, command] = args;
  if (MACHINE_COMMAND_GROUPS.has(group)) return true;
  if (group === "agent") {
    if (command === "attach") return false;
    if (command !== "explain") return true;
    return !args.some((arg) => arg === "--file" || arg.startsWith("--file="));
  }
  if (group === "api") return command === "snapshot";
  if (group === "status") return command === "server";
  if (group === "plugin") return MACHINE_PLUGIN_COMMANDS.has(command);
  if (group === "server") return MACHINE_SERVER_COMMANDS.has(command);
  return false;
}

export async function getMachines(): Promise<HerdrMachine[]> {
  return runHerdrJson<HerdrMachine[]>(["machine", "list", "--json"], { session: "", local: true });
}

export async function resolveMachine(label = selectedMachine()): Promise<HerdrMachine | undefined> {
  if (!label) return undefined;
  const machines = await getMachines();
  const machine = machines.find((item) => item.id === label || item.label === label);
  if (!machine) {
    throw new HerdrError(
      `Saved machine “${label}” was not found`,
      "machine_not_found",
      "Run `herdr machine list` and use an enabled saved-machine label or ID in the extension preferences.",
    );
  }
  if (!machine.enabled) {
    throw new HerdrError(
      `Saved machine “${label}” is disabled`,
      "machine_disabled",
      "Enable it with `herdr machine enable`.",
    );
  }
  return machine;
}

/** The target selected by the legacy preference, for single-target commands. */
export async function resolveSelectedTarget(): Promise<HerdrTarget> {
  const machine = await resolveMachine();
  if (machine) return machineTarget(machine);
  return localTarget(await resolveStoredSession());
}

export async function runHerdr(args: string[], options: RunOptions = {}): Promise<string> {
  const binary = await resolveHerdrBinary();
  const session = options.target?.session ?? (await resolveSession(options.session));
  const machine =
    options.target !== undefined
      ? options.target.kind === "machine"
        ? options.target.machineId
        : undefined
      : options.local
        ? undefined
        : selectedMachine();
  const routingArgs = targetArgs(session, options.local, options.target);

  if (machine && !isMachineCommand(args)) {
    throw new HerdrError(
      `“${args.join(" ")}” is local-only`,
      "machine_command_unsupported",
      `The saved machine “${machine}” only accepts Herdr commands that support --machine. Choose Local in the extension preferences for session and installation management.`,
    );
  }

  return new Promise<string>((resolve, reject) => {
    execFile(
      binary,
      [...routingArgs, ...args],
      {
        timeout: options.timeout ?? 30_000,
        maxBuffer: 16 * 1024 * 1024,
        encoding: "utf8",
        signal: options.signal,
      },
      (error, stdout, stderr) => {
        const cliError = extractCliError(stderr);
        if (cliError) {
          if (session && !machine && cliError.code === STOPPED_SESSION_CODE)
            return reject(stoppedSessionError(session, cliError.detail ?? ""));
          return reject(cliError);
        }
        if (error) {
          const detail = stderr.trim() || stdout.trim() || error.message;
          const timedOut = "killed" in error && error.killed;
          // Read from stderr alone, and only when the command ran to
          // completion: `pane read` puts raw terminal text on stdout, which can
          // quote a refused connection of its own. A remote SSH failure is not
          // a local session's state, even when its saved session is `default`.
          if (session && !machine && !timedOut && isStoppedSessionStderr(stderr))
            return reject(stoppedSessionError(session, detail));
          return reject(
            new HerdrError(
              timedOut ? "The Herdr command timed out" : "Unable to run the Herdr command",
              timedOut ? "timeout" : "command_failed",
              detail,
            ),
          );
        }
        resolve(stdout);
      },
    );
  });
}

export async function runHerdrJson<T>(args: string[], options: RunOptions = {}): Promise<T> {
  const output = await runHerdr(args, options);
  try {
    const parsed = JSON.parse(output) as CliEnvelope<T> & T;
    if (parsed.error) throw new HerdrError(parsed.error.message || "Herdr command failed", parsed.error.code, output);
    return parsed.result === undefined ? (parsed as T) : parsed.result;
  } catch (error) {
    if (error instanceof HerdrError) throw error;
    throw new HerdrError("Herdr returned an unexpected response", "invalid_json", output.slice(0, 2_000));
  }
}

export async function getSnapshot(signal?: AbortSignal, session?: string): Promise<HerdrSnapshot> {
  const machine = selectedMachine();
  const result = await runHerdrJson<{ snapshot: HerdrSnapshot }>(["api", "snapshot"], {
    signal,
    session: machine ? "" : session,
  });
  if (!result.snapshot) throw new HerdrError("Herdr did not return a session snapshot", "invalid_snapshot");
  return result.snapshot;
}

/** Read one explicit local or saved-machine target. */
export async function getSnapshotForTarget(target: HerdrTarget, signal?: AbortSignal): Promise<HerdrSnapshot> {
  const result = await runHerdrJson<{ snapshot: HerdrSnapshot }>(["api", "snapshot"], {
    signal,
    target,
  });
  if (!result.snapshot) throw new HerdrError("Herdr did not return a session snapshot", "invalid_snapshot");
  return result.snapshot;
}

/**
 * Fetch Local plus every enabled saved machine. A slow or unreachable machine
 * becomes an error row rather than taking down the whole aggregate dashboard.
 * `localSession` lets callers resolve the local session once and include it in
 * their cache key; omitted callers read the persisted selection directly.
 */
export async function getAggregateSnapshot(signal?: AbortSignal, localSession?: string): Promise<AggregateSnapshot> {
  // Aggregate Local must not inherit a session pinned by a single-target view.
  const local = localTarget(localSession ?? (await resolveStoredSession()));
  const snapshotErrors: AggregateSnapshot["errors"] = [];
  let machineListError: AggregateSnapshot["errors"][number] | undefined;
  let machines: HerdrMachine[] = [];
  try {
    machines = (await getMachines()).filter((machine) => machine.enabled);
  } catch (error) {
    // A machine-list failure (including an older Herdr without `machine`) must
    // not hide the local server, which the user can still control.
    machineListError = {
      target: local,
      label: "Saved Machines",
      error: error instanceof Error ? error.message : String(error),
      cause: error,
    };
  }
  const targets = [local, ...machines.map(machineTarget)];

  const settled = await Promise.allSettled(targets.map((target) => getSnapshotForTarget(target, signal)));
  const snapshots: Array<{ target: HerdrTarget; snapshot: HerdrSnapshot }> = [];
  settled.forEach((result, index) => {
    const target = targets[index];
    if (result.status === "fulfilled") snapshots.push({ target, snapshot: result.value });
    else {
      snapshotErrors.push({
        target,
        error: result.reason instanceof Error ? result.reason.message : String(result.reason),
        cause: result.reason,
      });
    }
  });
  return {
    ...aggregateSnapshots(snapshots),
    // Keep attempted targets, including a failed one, so callers can show an
    // explicit unavailable row and resolve a targeted action to its owner.
    targets,
    // Snapshot failures come first: when Local is stopped, its actionable
    // session error must not be masked by a simultaneous machine-list failure.
    errors: machineListError ? [...snapshotErrors, machineListError] : snapshotErrors,
  };
}

export async function getSessions(): Promise<HerdrSession[]> {
  const response = await runHerdrJson<{ sessions: HerdrSession[] }>(["session", "list", "--json"], {
    session: "",
    local: true,
  });
  return response.sessions ?? [];
}

export async function focusResource(
  kind: "workspace" | "tab" | "pane" | "agent",
  id: string,
  target?: HerdrTarget,
): Promise<void> {
  const options = target ? { target } : {};
  if (kind === "pane") {
    await focusPane(id, target);
    return;
  }
  // `agent focus` moves the server's focus but leaves the attached client on
  // the tab it is drawing, so the agent's pane is focused again through the
  // tab-switching path. The call answers with the agent, naming that pane.
  if (kind === "agent") {
    const focused = await runHerdrJson<{ agent: PaneInfo }>(["agent", "focus", id], options);
    if (focused.agent?.pane_id) await focusPane(focused.agent.pane_id, target);
    return;
  }
  await runHerdr([kind, "focus", id], options);
}

type PaneDirection = "left" | "right" | "up" | "down";

interface PaneNeighborResponse {
  neighbor: {
    pane_id: string;
    direction: PaneDirection;
    neighbor_pane_id?: string;
  };
}

export async function focusPane(paneId: string, target?: HerdrTarget): Promise<void> {
  const options = target ? { target } : {};
  const pane = await runHerdrJson<{ pane: PaneInfo }>(["pane", "get", paneId], options);
  await runHerdr(["tab", "focus", pane.pane.tab_id], options);
  const layout = await runHerdrJson<{ layout: { focused_pane_id: string; panes: Array<{ pane_id: string }> } }>(
    ["pane", "layout", "--pane", paneId],
    options,
  );
  const start = layout.layout.focused_pane_id;
  if (start === paneId) return;

  const directions: PaneDirection[] = ["left", "right", "up", "down"];
  const parent = new Map<string, { from: string; direction: PaneDirection }>();
  const visited = new Set<string>([start]);
  const queue = [start];

  while (queue.length > 0 && !visited.has(paneId)) {
    const source = queue.shift()!;
    const neighbors = await Promise.all(
      directions.map(async (direction) => {
        const result = await runHerdrJson<PaneNeighborResponse>(
          ["pane", "neighbor", "--direction", direction, "--pane", source],
          options,
        );
        return { direction, paneId: result.neighbor.neighbor_pane_id };
      }),
    );
    for (const neighbor of neighbors) {
      if (!neighbor.paneId || visited.has(neighbor.paneId)) continue;
      visited.add(neighbor.paneId);
      parent.set(neighbor.paneId, { from: source, direction: neighbor.direction });
      queue.push(neighbor.paneId);
    }
  }

  if (!visited.has(paneId)) {
    throw new HerdrError("Herdr could not find a focus path to the selected pane", "pane_focus_path_not_found");
  }

  const path: Array<{ from: string; to: string; direction: PaneDirection }> = [];
  let current = paneId;
  while (current !== start) {
    const edge = parent.get(current);
    if (!edge) throw new HerdrError("Herdr returned an incomplete pane layout", "invalid_pane_layout");
    path.unshift({ from: edge.from, to: current, direction: edge.direction });
    current = edge.from;
  }
  for (const edge of path) {
    await runHerdr(["pane", "focus", "--direction", edge.direction, "--pane", edge.from], options);
  }
}

export async function readPane(target: string, lines: number, agent = false, targetRef?: HerdrTarget): Promise<string> {
  return runHerdr(
    [agent ? "agent" : "pane", "read", target, "--source", "recent-unwrapped", "--lines", String(lines)],
    targetRef ? { target: targetRef } : {},
  );
}

export async function sendAgentPrompt(target: string, prompt: string, targetRef?: HerdrTarget): Promise<void> {
  await runHerdr(["agent", "prompt", target, prompt], targetRef ? { target: targetRef } : {});
}

export async function sendAgentKeys(target: string, keys: string[], targetRef?: HerdrTarget): Promise<void> {
  await runHerdr(["agent", "send-keys", target, ...keys], targetRef ? { target: targetRef } : {});
}

export async function sendPaneKeys(target: string, keys: string[], targetRef?: HerdrTarget): Promise<void> {
  await runHerdr(["pane", "send-keys", target, ...keys], targetRef ? { target: targetRef } : {});
}

export async function runInPane(target: string, command: string, targetRef?: HerdrTarget): Promise<void> {
  await runHerdr(["pane", "run", target, command], targetRef ? { target: targetRef } : {});
}

export function getAgentTarget(agent: { name?: string; pane_id: string }): string {
  return agent.name || agent.pane_id;
}

/** The state of a `session list` read, as the cached-promise hooks report it. */
export interface SessionListState {
  data?: HerdrSession[];
  isLoading: boolean;
  error?: unknown;
}

/**
 * Whether `name` is among the listed Sessions. Herdr 0.9 reports a Session that
 * does not exist exactly like a Stopped one, and `herdr --session` creates what
 * it cannot find, so a start is offered only for a listed Session. Only a
 * settled, successful listing is evidence: the hooks keep the previous list
 * while a refresh is in flight or after one fails, so a Session deleted in the
 * meantime would otherwise still read as listed. Anything else is unknown, and
 * unknown never earns a start.
 */
export function sessionPresence(list: SessionListState, name: string): "listed" | "missing" | "unknown" {
  if (list.isLoading || list.error !== undefined || list.data === undefined) return "unknown";
  return list.data.some((session) => session.name === name) ? "listed" : "missing";
}

/** The Session a failure names when its server is Stopped, so views can offer to start it. */
export function stoppedSessionOf(error: unknown): string | undefined {
  return error instanceof HerdrError && error.code === "session_not_running" ? error.session : undefined;
}

export function formatHerdrError(error: unknown): { title: string; message?: string } {
  if (error instanceof HerdrError) return { title: error.message, message: error.detail };
  if (error instanceof Error) return { title: error.message };
  return { title: "Unexpected Herdr error", message: String(error) };
}
