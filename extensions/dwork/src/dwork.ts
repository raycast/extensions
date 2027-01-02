import { execFile, spawn, type ChildProcess } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
const names = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const tokens = /^[a-f0-9]{32}$/;
const MAX_OUTPUT = 512 * 1024;
const MAX_READ = 4 * 1024 * 1024;
export type Lifecycle = "up" | "switch" | "down";

export interface Workspace {
  name: string;
  path: string;
  directory_available: boolean;
  status: string;
  temporary_locked: boolean;
  protected: boolean;
  containers: { running: number; total: number } | null;
  tasks: { running: number; unresolved: number };
  hostServices?: { active: number; total: number; unknown: number };
}

export interface Inventory {
  workspaces: Workspace[];
  dockerError?: string;
}

export interface Prompt {
  id: string;
  prompt: string;
  pending: true;
}

export interface OperationState {
  running: boolean;
  output: string;
  prompt?: Prompt;
  exitCode?: number | null;
  declined: boolean;
  approvals: number;
  error?: string;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function pair(value: unknown, first: string, second: string): value is Record<string, number> {
  return record(value) && count(value[first]) && count(value[second]);
}

const knownHostStates = new Set(["active", "reloading", "activating", "deactivating", "inactive", "failed", "missing"]);

function hostCounts(value: unknown): Workspace["hostServices"] {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every((service: unknown) =>
    record(service) && typeof service.name === "string" && service.name.length > 0 &&
    typeof service.driver === "string" && service.driver.length > 0 &&
    typeof service.unit === "string" && service.unit.length > 0 &&
    typeof service.state === "string" && service.state.length > 0)) {
    throw new Error("Invalid Dwork host service status.");
  }
  return {
    active: value.filter((service) => service.state === "active").length,
    total: value.length,
    unknown: value.filter((service) => !knownHostStates.has(service.state)).length,
  };
}

export function parseInventory(raw: string): Inventory {
  const snapshot: unknown = JSON.parse(raw);
  if (!record(snapshot) || snapshot.schema_version !== 1 || snapshot.scope !== "registered" ||
      !record(snapshot.docker) || !Array.isArray(snapshot.workspaces)) {
    throw new Error("Unsupported Dwork inventory; Dwork 0.7.0 or newer is required.");
  }
  const seen = new Set<string>();
  const workspaces = snapshot.workspaces.map((row): Workspace => {
    if (!record(row) || typeof row.name !== "string" || !names.test(row.name) ||
        seen.has(row.name) || typeof row.path !== "string" || !isAbsolute(row.path) ||
        typeof row.directory_available !== "boolean" || typeof row.status !== "string" ||
        typeof row.temporary_locked !== "boolean" || !Array.isArray(row.members) ||
        !row.members.every((member: unknown) => record(member) && typeof member.protected === "boolean" &&
          typeof member.kept === "boolean") ||
        (row.containers !== null && !pair(row.containers, "running", "total")) ||
        !pair(row.tasks, "running", "unresolved")) {
      throw new Error("Invalid workspace row in Dwork inventory.");
    }
    seen.add(row.name);
    return {
      name: row.name, path: row.path, directory_available: row.directory_available, status: row.status,
      temporary_locked: row.temporary_locked,
      protected: row.temporary_locked || row.members.some((member) => member.protected || member.kept),
      containers: row.containers as Workspace["containers"],
      tasks: row.tasks as Workspace["tasks"],
      hostServices: hostCounts(row.host_services),
    };
  });
  return { workspaces, dockerError: typeof snapshot.docker.error === "string" ? snapshot.docker.error : undefined };
}

export function parsePrompt(raw: string): Prompt | undefined {
  const value: unknown = JSON.parse(raw);
  if (!record(value) || typeof value.id !== "string" || !tokens.test(value.id) ||
      typeof value.prompt !== "string" || !value.prompt || value.pending !== true) return undefined;
  return { id: value.id, prompt: value.prompt, pending: true };
}

export function lifecycleArgs(action: Lifecycle, name: string): string[] {
  if (!["up", "switch", "down"].includes(action) || !names.test(name)) {
    throw new Error("Invalid named workspace command.");
  }
  return action === "down" ? [action, name] : [action, name, "--confirm-plan"];
}

export function cleanEnvironment(): NodeJS.ProcessEnv {
  const { DWORK_FRONTEND_DIR: _frontend, ...env } = process.env;
  const path = [...new Set([...(env.PATH ?? "").split(delimiter).filter(isAbsolute),
    join(homedir(), ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"])];
  return { ...env, PATH: path.join(delimiter), NO_COLOR: "1", PYTHONUNBUFFERED: "1" };
}

export async function resolveDwork(preference = ""): Promise<string> {
  let explicit = preference.trim();
  if (explicit.startsWith("~/")) explicit = join(homedir(), explicit.slice(2));
  if (explicit && !isAbsolute(explicit)) throw new Error("Set Dwork Executable to an absolute file path.");
  const search = explicit ? [explicit] : [
    join(homedir(), ".local", "bin", "dwork"), "/opt/homebrew/bin/dwork", "/usr/local/bin/dwork",
    ...(cleanEnvironment().PATH ?? "").split(delimiter).filter(isAbsolute).map((dir) => join(dir, "dwork")),
  ];
  for (const candidate of search) {
    try {
      if (!(await stat(candidate)).isFile()) continue;
      await access(candidate, constants.X_OK);
    } catch { continue; }
    // Preserve the launcher path: some wrappers resolve companion files relative to it.
    const { stdout } = await execute(candidate, ["--version"], { cwd: homedir(), env: cleanEnvironment(), timeout: 5000 });
    const parsed = /^dwork\s+(\d+)\.(\d+)\.(\d+)\s*$/.exec(stdout);
    if (!parsed || (Number(parsed[1]) === 0 && Number(parsed[2]) < 7)) {
      throw new Error("Dwork 0.7.0 or newer is required.");
    }
    return candidate;
  }
  throw new Error("Dwork executable not found. Install Dwork or set Dwork Executable in extension preferences.");
}

export async function listWorkspaces(executable: string): Promise<Inventory> {
  const { stdout } = await execute(executable, ["list", "--json"], {
    cwd: homedir(), env: cleanEnvironment(), timeout: 30_000, maxBuffer: MAX_READ,
  });
  return parseInventory(stdout);
}

export async function findCurrentRegistration(executable: string, previous: Workspace): Promise<Workspace> {
  const inventory = await listWorkspaces(executable);
  const current = inventory.workspaces.find((row) => row.name === previous.name);
  if (!current || current.path !== previous.path) throw new Error("Workspace registration changed. Refresh and retry.");
  return current;
}

export async function verifyRegisteredFolder(executable: string, previous: Workspace): Promise<string> {
  const current = await findCurrentRegistration(executable, previous);
  if (!current.directory_available) throw new Error("Workspace directory unavailable.");
  return verifyFolder(current.path);
}

export async function verifyFolder(path: string): Promise<string> {
  if (!isAbsolute(path) || !(await stat(path)).isDirectory()) throw new Error("Workspace directory unavailable.");
  return realpath(path);
}

type Listener = (state: OperationState) => void;

export class Operation {
  private root?: string;
  private process?: ChildProcess;
  private timer?: ReturnType<typeof setTimeout>;
  private listeners = new Set<Listener>();
  private answered = new Set<string>();
  private answering = false;
  private abandoned = false;
  private bytes = 0;
  private overflow = false;
  private presented?: string;
  private markerCount = 0;
  private readonly started = Date.now();
  private state: OperationState = { running: true, output: "", declined: false, approvals: 0 };

  readonly executable: string;
  readonly action: Lifecycle;
  readonly workspace: Workspace;
  constructor(executable: string, action: Lifecycle, workspace: Workspace) {
    this.executable = executable;
    this.action = action;
    this.workspace = workspace;
  }

  snapshot(): OperationState { return { ...this.state }; }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => { this.listeners.delete(listener); };
  }

  private notify() {
    for (const listener of this.listeners) listener(this.snapshot());
  }

  async start() {
    try {
      const current = await findCurrentRegistration(this.executable, this.workspace);
      if (this.action !== "down" && !current.directory_available) throw new Error("Workspace directory unavailable.");
      if (this.abandoned) throw new Error("Operation cancelled before execution.");
      this.root = await mkdtemp(join(tmpdir(), "dwork-raycast-"));
      if (this.abandoned) throw new Error("Operation cancelled before execution.");
      this.process = spawn(this.executable, lifecycleArgs(this.action, current.name), {
        cwd: homedir(), env: { ...cleanEnvironment(), DWORK_FRONTEND_DIR: this.root },
        stdio: ["ignore", "pipe", "pipe"], shell: false,
      });
      this.process.stdout?.on("data", (chunk: Buffer) => this.append(chunk));
      this.process.stderr?.on("data", (chunk: Buffer) => this.append(chunk));
      this.process.on("error", (error) => { this.state.error = error.message; this.notify(); });
      this.process.on("close", (code) => { void this.finish(code); });
      this.poll();
    } catch (error) {
      this.state.error = error instanceof Error ? error.message : String(error);
      await this.finish(null);
    }
  }

  private append(chunk: Buffer) {
    this.bytes += chunk.byteLength;
    if (this.bytes > MAX_OUTPUT) {
      if (!this.overflow) {
        this.overflow = true;
        this.state.output += "\n[Output limit exceeded; subsequent prompts cannot be approved.]";
      }
    } else {
      this.state.output += chunk.toString("utf8");
    }
    if (this.state.output.includes("Frontend confirmation expired; consent declined.")) this.state.declined = true;
    this.notify();
  }

  private async readPrompt(): Promise<Prompt | undefined> {
    if (!this.root) return undefined;
    try {
      const path = join(this.root, "prompt.json");
      if ((await stat(path)).size > MAX_OUTPUT) return undefined;
      return parsePrompt(await readFile(path, "utf8"));
    } catch { return undefined; }
  }

  private poll() {
    this.timer = setTimeout(async () => {
      if (!this.state.running) return;
      const prompt = await this.readPrompt();
      if (!this.state.running) return;
      if (this.presented && this.presented !== prompt?.id && !this.answered.has(this.presented)) {
        this.state.declined = true;
      }
      if (prompt && !this.answered.has(prompt.id)) {
        // The CLI writes prompt.json immediately before printing the marker. Only
        // present approval once the preceding stdout plan has reached Raycast.
        const marker = " [waiting for frontend confirmation]";
        const lastMarker = this.state.output.lastIndexOf(marker);
        const markerCount = this.state.output.split(marker).length - 1;
        const currentMarker = prompt.prompt + marker;
        if (this.presented !== prompt.id && markerCount > this.markerCount &&
            lastMarker >= 0 && this.state.output.slice(0, lastMarker + marker.length).endsWith(currentMarker)) {
          this.markerCount = markerCount;
          this.presented = prompt.id;
        }
        this.state.prompt = this.presented === prompt.id ? prompt : undefined;
        if (this.abandoned || this.overflow) {
          await this.answer(prompt.id, false).catch(() => undefined);
        }
      } else {
        this.state.prompt = undefined;
      }
      // Never interrupt a lifecycle operation after any approval. The CLI
      // owns post-approval task and health timeouts; preflight can be interrupted.
      if (!prompt && this.state.approvals === 0 && Date.now() - this.started > 60_000) {
        this.state.error = "Dwork did not present a plan within 60 seconds. Check status before retrying.";
        this.process?.kill("SIGINT");
      }
      this.notify();
      if (this.state.running) this.poll();
    }, 250);
  }

  async answer(id: string, approve: boolean): Promise<void> {
    if (this.answering || !this.state.running || this.answered.has(id) || !this.root) {
      throw new Error("Confirmation is no longer pending.");
    }
    if (approve && (this.abandoned || this.overflow || this.state.prompt?.id !== id)) {
      throw new Error("Cannot approve an abandoned or incomplete plan.");
    }
    this.answering = true;
    try {
      const live = await this.readPrompt();
      if (!this.state.running || !live || live.id !== id) throw new Error("Confirmation expired.");
      if (approve && (this.abandoned || this.overflow)) throw new Error("Cannot approve this plan.");
      const temporary = join(this.root, "reply-" + id + ".tmp");
      await writeFile(temporary, JSON.stringify({ id, approve }), { mode: 0o600, flag: "wx" });
      // Re-read just before publication. The CLI independently checks exact IDs.
      if (!this.state.running || (await this.readPrompt())?.id !== id ||
          (approve && (this.abandoned || this.overflow))) {
        await rm(temporary, { force: true });
        throw new Error("Confirmation expired.");
      }
      await rename(temporary, join(this.root, "reply.json"));
      this.answered.add(id);
      this.state.prompt = undefined;
      if (approve) this.state.approvals++;
      else this.state.declined = true;
      this.notify();
    } finally { this.answering = false; }
  }

  abandon() {
    // Leaving the view never approves another prompt and does not kill a task
    // whose plan the user has already accepted.
    this.abandoned = true;
    if (this.state.running) {
      this.state.declined = true;
      if (this.state.prompt) void this.answer(this.state.prompt.id, false).catch(() => undefined);
    }
  }

  private async finish(exitCode: number | null) {
    if (!this.state.running) return;
    if (this.timer) clearTimeout(this.timer);
    this.state.running = false;
    this.state.exitCode = exitCode;
    this.state.prompt = undefined;
    if (this.root) await rm(this.root, { recursive: true, force: true }).catch(() => undefined);
    this.notify();
  }
}

export function successfulActivation(action: Lifecycle, state: OperationState): boolean {
  // Dwork returns zero when the user declines a plan. The exact-ID transport
  // is our evidence of consent rather than the process code alone.
  return action !== "down" && !state.running && state.exitCode === 0 && !state.error &&
    !state.declined && state.approvals > 0 &&
    !state.output.includes("Cancelled;") &&
    !state.output.includes("Frontend confirmation expired; consent declined.");
}
