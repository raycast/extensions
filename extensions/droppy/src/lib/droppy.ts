import { getApplications, open } from "@raycast/api";
import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";

/**
 * Droppy's own MCP server is the whole API: the extension starts the
 * `droppy-mcp` helper that ships inside Droppy.app and speaks JSON-RPC over
 * its stdin and stdout, one message per line. Droppy checks who started the
 * helper, asks the user once whether Raycast may use it, and keeps every
 * permission behind its own switches in Settings, Droplet Store, MCP.
 */

export const DROPPY_BUNDLE_ID = "iordv.Droppy";
export const DROPPY_WEBSITE = "https://getdroppy.app";
/** The MCP droplet's page, where its switch and every permission live. */
export const MCP_DROPLET_URL = "droppy://store/mcp";

const DEFAULT_APP_PATH = "/Applications/Droppy.app";
const HELPER_RELATIVE_PATH = "Contents/Helpers/droppy-mcp";
const PROTOCOL_VERSION = "2025-11-25";
const CLIENT_VERSION = "1.0.0";
/** Droppy gives a question it asks the user 120 seconds; a call may wait that long. */
const DEFAULT_TIMEOUT_MS = 135_000;
const INITIALIZE_TIMEOUT_MS = 25_000;
/**
 * Raycast stops a widget after 30 seconds, so a widget's read or action has
 * this long in all, finding Droppy and starting the helper included. Work
 * that needs longer (anything Droppy asks the user about) opens a command.
 */
export const WIDGET_DEADLINE_MS = 10_000;

export type DroppyScope =
  | "clipboard"
  | "files"
  | "calendar"
  | "timers"
  | "alerts"
  | "media"
  | "settings"
  | "droplets"
  | "capture"
  | "transform"
  | "thunderstorm"
  | "write"
  | "destructive";

export type DroppyErrorKind =
  /** Droppy.app is not on this Mac. */
  | "not-installed"
  /** The MCP droplet is off, or Droppy has not started its server. */
  | "mcp-off"
  /** Droppy is asking the user whether Raycast may use it. */
  | "asking"
  /** The user said no to Raycast, or has not answered yet. */
  | "not-allowed"
  /** A permission this call needs is off. */
  | "scope-off"
  /** The Mac is locked, so Droppy asks nothing. */
  | "locked"
  /** The tool is not there: its droplet is not installed or not on. */
  | "unavailable"
  /** Too many calls at once, or another app's question is up. */
  | "busy"
  /** Droppy did not answer in time. */
  | "timeout"
  | "failed";

export class DroppyError extends Error {
  readonly kind: DroppyErrorKind;
  /** The permission's title as Droppy names it, for `scope-off`; the droplet's name, for `unavailable`. */
  readonly scopeTitle?: string;
  /** The droplet's Store id, for `unavailable`, so the fix opens its Store page. */
  readonly dropletID?: string;

  constructor(kind: DroppyErrorKind, message: string, scopeTitle?: string, dropletID?: string) {
    super(message);
    this.name = "DroppyError";
    this.kind = kind;
    this.scopeTitle = scopeTitle;
    this.dropletID = dropletID;
  }
}

/** Store ids for droplets whose refusal names them without one. */
const KNOWN_DROPLET_IDS: Record<string, string> = { calendar: "todo", notes: "notes" };

/** Turns the text Droppy or its helper refused a call with into a kind the UI can act on. */
export function classifyDroppyMessage(message: string): DroppyError {
  const text = message.trim();
  const scope = text.match(/Turn on "([^"]+)" in Droppy Settings/);
  if (scope) return new DroppyError("scope-off", text, scope[1]);
  if (/MCP server is off|did not start its MCP server|not serving MCP/i.test(text)) {
    return new DroppyError("mcp-off", text);
  }
  if (/Droppy is asking you now/i.test(text)) return new DroppyError("asking", text);
  if (/You did not allow|to use Droppy first/i.test(text)) return new DroppyError("not-allowed", text);
  if (/Droppy is asking about another app|Too many calls|too many AI app sessions/i.test(text)) {
    return new DroppyError("busy", text);
  }
  if (/Your Mac is locked/i.test(text)) return new DroppyError("locked", text);
  // "The Notes droplet is off." or "Pomodoro is off. Turn it on in Droppy Settings, Droplet Store, … id pomodoro".
  const droplet =
    text.match(/^The ([\w ]+) droplet is off/i) ??
    text.match(/^([\w ]+) is off\. Turn it on in Droppy Settings, Droplet Store/);
  if (droplet) {
    const name = droplet[1];
    const id = text.match(/\bid (\w+)\)/)?.[1] ?? KNOWN_DROPLET_IDS[name.toLowerCase()];
    return new DroppyError("unavailable", text, name, id);
  }
  if (/must run from inside Droppy\.app|Reinstall Droppy/i.test(text)) return new DroppyError("not-installed", text);
  return new DroppyError("failed", text || "Droppy did not answer.");
}

export function asDroppyError(error: unknown): DroppyError {
  if (error instanceof DroppyError) return error;
  if (error instanceof Error) return classifyDroppyMessage(error.message);
  return classifyDroppyMessage(String(error));
}

// MARK: - Finding Droppy

let cached: { path: string; at: number } | undefined;
/** Long enough to skip the lookup on every call, short enough to follow a switch between builds. */
const APP_CACHE_MS = 15_000;

/** The executables of the apps running right now, as full paths. */
function runningExecutables(): Promise<Set<string>> {
  return new Promise((resolve) => {
    execFile("/bin/ps", ["-axo", "comm="], { maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
      resolve(new Set(error ? [] : stdout.split("\n").map((line) => line.trim())));
    });
  });
}

/**
 * Where Droppy is, or undefined when it is not installed. Droppy's builds
 * (the release and a developer copy) each carry the helper; the one that is
 * running is the one serving MCP, so it wins, and the release otherwise.
 */
export async function findDroppyApp(): Promise<string | undefined> {
  if (cached && Date.now() - cached.at < APP_CACHE_MS && existsSync(cached.path)) return cached.path;
  const applications = await getApplications();
  const builds = applications
    .filter((app) => app.bundleId === DROPPY_BUNDLE_ID || app.bundleId?.startsWith(`${DROPPY_BUNDLE_ID}Dev`))
    .map((app) => path.resolve(app.path));
  if (!builds.some((build) => path.resolve(build) === DEFAULT_APP_PATH) && existsSync(DEFAULT_APP_PATH)) {
    builds.push(DEFAULT_APP_PATH);
  }
  const installed = builds.filter((build) => existsSync(path.join(build, HELPER_RELATIVE_PATH)));
  if (installed.length === 0) return undefined;
  const running = await runningExecutables();
  const isRunning = (build: string) => [...running].some((exe) => exe.startsWith(`${build}/Contents/MacOS/`));
  const release = installed.find((build) => build === DEFAULT_APP_PATH) ?? installed[0];
  const choice = (isRunning(release) ? release : installed.find(isRunning)) ?? release;
  cached = { path: choice, at: Date.now() };
  return choice;
}

export async function isDroppyInstalled(): Promise<boolean> {
  return (await findDroppyApp()) !== undefined;
}

// MARK: - The connection

type JSONObject = Record<string, unknown>;

type Pending = {
  resolve: (value: JSONObject) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

class DroppyConnection {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, Pending>();
  private nextID = 1;
  private stderr = "";
  private closed = false;
  private readonly onClose: () => void;

  private constructor(helperPath: string, onClose: () => void) {
    this.onClose = onClose;
    this.child = spawn(helperPath, [], { stdio: ["pipe", "pipe", "pipe"] });
    this.child.stdin.on("error", () => undefined);
    this.child.stderr.setEncoding("utf8");
    this.child.stderr.on("data", (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-4000);
    });
    const lines = createInterface({ input: this.child.stdout });
    lines.on("line", (line) => this.receive(line));
    this.child.on("error", (error) => this.close(error.message));
    this.child.on("exit", () => this.close());
  }

  static async open(onClose: () => void): Promise<DroppyConnection> {
    const appPath = await findDroppyApp();
    if (!appPath) throw new DroppyError("not-installed", "Droppy is not installed on this Mac.");
    const connection = new DroppyConnection(path.join(appPath, HELPER_RELATIVE_PATH), onClose);
    try {
      await connection.request(
        "initialize",
        {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: "Raycast", title: "Droppy for Raycast", version: CLIENT_VERSION },
        },
        INITIALIZE_TIMEOUT_MS,
      );
      connection.notify("notifications/initialized");
      return connection;
    } catch (error) {
      connection.dispose();
      throw error;
    }
  }

  request(method: string, params: JSONObject = {}, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<JSONObject> {
    if (this.closed) return Promise.reject(new DroppyError("failed", "Droppy closed the connection. Try again."));
    const id = this.nextID++;
    return new Promise<JSONObject>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new DroppyError("timeout", "Droppy took too long to answer."));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method: string, params?: JSONObject) {
    this.send(params ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", method });
  }

  dispose() {
    this.closed = true;
    this.child.stdin.end();
    this.rejectAll(new DroppyError("failed", "The connection to Droppy was closed."));
  }

  private send(message: JSONObject) {
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private receive(line: string) {
    if (!line.trim()) return;
    let message: JSONObject;
    try {
      message = JSON.parse(line) as JSONObject;
    } catch {
      return;
    }
    const id = message.id;
    // A request from Droppy (a ping): answer it so the session stays healthy.
    if (typeof message.method === "string") {
      if (id !== undefined && id !== null) {
        if (message.method === "ping") this.send({ jsonrpc: "2.0", id, result: {} });
        else this.send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
      }
      return;
    }
    if (typeof id !== "number") return;
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    const error = message.error as { message?: string; code?: number; data?: JSONObject } | undefined;
    if (error) {
      const text = error.message ?? "Droppy refused the request.";
      if (/^Unknown tool$/i.test(text)) {
        pending.reject(new DroppyError("unavailable", "This needs a droplet that is off in Droppy."));
      } else {
        pending.reject(classifyDroppyMessage(text));
      }
      return;
    }
    pending.resolve((message.result as JSONObject) ?? {});
  }

  private close(reason?: string) {
    if (this.closed && this.pending.size === 0) return;
    this.closed = true;
    const detail = (reason ?? this.stderr).trim();
    this.rejectAll(detail ? classifyDroppyMessage(detail) : new DroppyError("failed", "Droppy stopped answering."));
    this.onClose();
  }

  private rejectAll(error: Error) {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
  }
}

let shared: Promise<DroppyConnection> | undefined;

function connection(): Promise<DroppyConnection> {
  if (!shared) {
    const opening = DroppyConnection.open(() => {
      if (shared === opening) shared = undefined;
    });
    shared = opening;
    opening.catch(() => {
      if (shared === opening) shared = undefined;
    });
  }
  return shared;
}

/**
 * The shared connection, or a timeout once `deadline` (a `Date.now()` time)
 * passes. Finding Droppy and starting its helper count against the deadline.
 */
async function connectionBefore(deadline?: number): Promise<DroppyConnection> {
  const opening = connection();
  if (deadline === undefined) return opening;
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new DroppyError("timeout", "Droppy took too long to answer.")),
      Math.max(0, deadline - Date.now()),
    );
  });
  try {
    return await Promise.race([opening, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** The time a request may take: its own timeout, cut short by the deadline. */
function requestTimeout(options: CallOptions): number {
  const own = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (options.deadlineMs === undefined) return own;
  return Math.max(1, Math.min(own, options.deadlineMs - Date.now()));
}

/** Closes the helper. A command needs this only when it must end before Raycast ends it. */
export async function disconnect() {
  const current = shared;
  shared = undefined;
  if (current) (await current.catch(() => undefined))?.dispose();
}

// MARK: - Tools

export type ToolImage = { data: string; mimeType: string };

export type ToolResult<T> = {
  /** `structuredContent`, or the JSON a text block holds. */
  data: T;
  /** Every text block, joined. */
  text: string;
  images: ToolImage[];
};

type ContentBlock = { type?: string; text?: string; data?: string; mimeType?: string };

export type CallOptions = {
  /** How long the request may wait for Droppy's answer once the helper runs. */
  timeoutMs?: number;
  /**
   * A `Date.now()` time by which the whole call, starting the helper included,
   * has an answer or fails with a timeout. Widgets use {@link widgetDeadline}.
   */
  deadlineMs?: number;
};

/** The deadline for one widget read or action. */
export function widgetDeadline(): CallOptions {
  return { deadlineMs: Date.now() + WIDGET_DEADLINE_MS };
}

export async function callTool<T = JSONObject>(
  name: string,
  args: JSONObject = {},
  options: CallOptions = {},
): Promise<ToolResult<T>> {
  const client = await connectionBefore(options.deadlineMs);
  const result = await client.request("tools/call", { name, arguments: args }, requestTimeout(options));
  const blocks = (Array.isArray(result.content) ? result.content : []) as ContentBlock[];
  const texts = blocks.filter((block) => block.type === "text" && typeof block.text === "string").map((b) => b.text!);
  const text = texts.join("\n\n");
  // A refusal is one sentence; a failed batch adds its JSON after the summary, which a toast should not show.
  if (result.isError === true) throw classifyDroppyMessage(texts[0] ?? text);
  const images = blocks
    .filter((block) => block.type === "image" && block.data && block.mimeType)
    .map((block) => ({ data: block.data!, mimeType: block.mimeType! }));
  let data = result.structuredContent as T | undefined;
  if (data === undefined) {
    for (const candidate of [...texts].reverse()) {
      try {
        data = JSON.parse(candidate) as T;
        break;
      } catch {
        // Not JSON: a summary line.
      }
    }
  }
  return { data: (data ?? ({} as T)) as T, text, images };
}

/** Calls a tool and returns only its data. */
export async function tool<T = JSONObject>(name: string, args: JSONObject = {}, options?: CallOptions) {
  return (await callTool<T>(name, args, options)).data;
}

export type ResourceContents = { uri: string; mimeType?: string; text?: string; blob?: string };

export async function readResource(uri: string, options: CallOptions = {}): Promise<ResourceContents[]> {
  const client = await connectionBefore(options.deadlineMs);
  const result = await client.request("resources/read", { uri }, requestTimeout(options));
  return (Array.isArray(result.contents) ? result.contents : []) as ResourceContents[];
}

/** Reads a resource whose text is JSON. */
export async function readJSONResource<T>(uri: string, options?: CallOptions): Promise<T> {
  const [first] = await readResource(uri, options);
  if (!first?.text) throw new DroppyError("failed", "Droppy returned nothing for this.");
  return JSON.parse(first.text) as T;
}

// MARK: - Status

export type DroppyScopeStatus = { id: DroppyScope; title: string; granted: boolean };

export type DroppyStatus = {
  app: string;
  version: string;
  mcp: string;
  client: string;
  approved: boolean;
  scopes: DroppyScopeStatus[];
  hint?: string;
};

/** `droppy_status`: the one tool Droppy answers before Raycast is allowed, and the way it asks. */
export async function getStatus(): Promise<DroppyStatus> {
  return tool<DroppyStatus>("droppy_status", {}, { timeoutMs: 20_000 });
}

export function missingScopes(status: DroppyStatus, needed: DroppyScope[]): DroppyScopeStatus[] {
  return needed
    .map((id) => status.scopes.find((scope) => scope.id === id))
    .filter((scope): scope is DroppyScopeStatus => scope !== undefined && !scope.granted);
}

// MARK: - Links

/** Opens a `droppy://` link: the actions Droppy takes from Alfred, Shortcuts and scripts. */
export async function openDroppyLink(action: string, query: Record<string, string | string[] | undefined> = {}) {
  // Percent-encoded by hand: URLSearchParams writes spaces as "+", which
  // Droppy reads literally, so "My File.png" would arrive as "My+File.png".
  const search = Object.entries(query)
    .flatMap(([key, value]) =>
      value === undefined
        ? []
        : (Array.isArray(value) ? value : [value]).map(
            (item) => `${encodeURIComponent(key)}=${encodeURIComponent(item)}`,
          ),
    )
    .join("&");
  const appPath = await findDroppyApp();
  if (!appPath) throw new DroppyError("not-installed", "Droppy is not installed on this Mac.");
  await open(`droppy://${action}${search ? `?${search}` : ""}`, appPath);
}

export async function openMCPDroplet() {
  const appPath = await findDroppyApp();
  if (!appPath) {
    await open(DROPPY_WEBSITE);
    return;
  }
  await open(MCP_DROPLET_URL, appPath);
}

export async function openDroppy() {
  const appPath = await findDroppyApp();
  await open(appPath ?? DROPPY_WEBSITE);
}
