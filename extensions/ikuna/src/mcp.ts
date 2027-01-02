import { spawn } from "node:child_process";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  assertHelperReadable,
  attachCappedLineReader,
  formatTimeoutMessage,
  HELPER_MISSING_CODE,
  HELPER_MISSING_MESSAGE,
  helperLaunchArgs,
  OVERSIZE_CODE,
  prefixStripHelperOutput,
  REQUEST_TIMEOUT_MS,
  resolveHelperPath,
  TIMEOUT_CODE,
} from "./helper";

type JsonObject = Record<string, unknown>;

interface JsonRpcResponse {
  method?: string;
  id?: number;
  result?: JsonObject;
  error?: { code?: number; message?: string; data?: unknown };
}

export type SpawnFn = (
  command: string,
  args: readonly string[],
  options: { stdio: ["pipe", "pipe", "pipe"] },
) => ChildProcessWithoutNullStreams;

export interface IkunaMcpClientOptions {
  spawn?: SpawnFn;
  execPath?: string;
  helperPath?: string;
  requestTimeoutMs?: number;
}

export class IkunaMcpError extends Error {
  readonly code?: string;
  readonly details?: unknown;

  constructor(message: string, code?: string, details?: unknown) {
    super(message);
    this.name = "IkunaMcpError";
    this.code = code;
    this.details = details;
  }
}

/** One stdio session for one Raycast command invocation. */
export class IkunaMcpClient {
  private child: ChildProcessWithoutNullStreams | null = null;
  private readonly pending = new Map<
    number,
    {
      resolve: (response: JsonRpcResponse) => void;
      reject: (error: Error) => void;
      timeout: NodeJS.Timeout;
    }
  >();
  private nextRequestID = 1;
  private startPromise?: Promise<void>;
  private stderr = "";
  private closed = false;
  private readonly options: IkunaMcpClientOptions;

  constructor(options: IkunaMcpClientOptions = {}) {
    this.options = options;
  }

  get sessionChild(): ChildProcessWithoutNullStreams | null {
    return this.child;
  }

  async listIkunas(): Promise<IkunaList> {
    return this.callTool("list_ikunas") as Promise<IkunaList>;
  }

  async activitySummary(localDate?: string): Promise<ActivitySummaryResponse> {
    const args: JsonObject = {};
    if (localDate) args.localDate = localDate;
    return this.callTool("get_activity_summary", args) as Promise<ActivitySummaryResponse>;
  }

  async activityRange(startDate?: string, endDate?: string): Promise<ActivityRangeResponse> {
    const args: JsonObject = {};
    if (startDate) args.startDate = startDate;
    if (endDate) args.endDate = endDate;
    return this.callTool("get_activity_range", args) as Promise<ActivityRangeResponse>;
  }

  async productivityTrends(period: "week" | "month" = "week"): Promise<ProductivityTrendsResponse> {
    return this.callTool("get_productivity_trends", { period }) as Promise<ProductivityTrendsResponse>;
  }

  async control(
    action: IkunaControlAction,
    ikunaID?: string,
    options?: { durationMinutes?: number },
  ): Promise<ControlResult> {
    const requestID = randomUUID();
    const arguments_: JsonObject = {
      action,
      metadata: {
        requestID,
        idempotencyKey: `raycast-${action}-${randomUUID()}`,
        // Each caller gets explicit Raycast approval before this value is sent.
        confirmed: true,
      },
    };
    if (ikunaID) arguments_.ikunaID = ikunaID;
    if (options?.durationMinutes !== undefined) arguments_.durationMinutes = options.durationMinutes;
    return this.callTool("control_ikuna", arguments_) as Promise<ControlResult>;
  }

  async armFocusShield(durationMinutes = 50): Promise<ControlResult> {
    const requestID = randomUUID();
    return this.callTool("arm_focus_shield", {
      durationMinutes,
      metadata: {
        requestID,
        idempotencyKey: `raycast-focus-shield-${randomUUID()}`,
        confirmed: true,
      },
    }) as Promise<ControlResult>;
  }

  async restoreLast(): Promise<ControlResult> {
    return this.control("restore_last");
  }

  async pauseTracking(durationMinutes?: number): Promise<ControlResult> {
    return this.control("pause_tracking", undefined, { durationMinutes });
  }

  async resumeTracking(): Promise<ControlResult> {
    return this.control("resume_tracking");
  }

  async close(): Promise<void> {
    this.closed = true;
    const child = this.child;
    this.child = null;
    for (const { reject, timeout } of this.pending.values()) {
      clearTimeout(timeout);
      reject(new IkunaMcpError("The Ikuna MCP session closed before the request completed."));
    }
    this.pending.clear();
    if (child && child.exitCode === null) {
      child.stdin.end();
      child.kill("SIGTERM");
    }
  }

  private async callTool(name: string, arguments_: JsonObject = {}): Promise<unknown> {
    const response = await this.request("tools/call", { name, arguments: arguments_ });
    if (response.error) throw new IkunaMcpError(response.error.message ?? "Ikuna rejected the request.");
    const result = response.result;
    if (!result) throw new IkunaMcpError("Ikuna returned an empty MCP response.");
    const payload = toolPayload(result);
    if (result.isError === true) {
      const error = payload as { message?: unknown; code?: unknown; details?: unknown };
      throw new IkunaMcpError(
        typeof error.message === "string" ? error.message : "Ikuna could not complete the request.",
        typeof error.code === "string" ? error.code : undefined,
        error.details,
      );
    }
    return payload;
  }

  private async request(method: string, params: JsonObject): Promise<JsonRpcResponse> {
    await this.start();
    if (!this.child || this.closed) throw new IkunaMcpError("The Ikuna MCP session is no longer available.");
    const id = this.nextRequestID++;
    const request = JSON.stringify({ jsonrpc: "2.0", id, method, params });
    return this.send(id, request);
  }

  private async start(): Promise<void> {
    if (this.startPromise) return this.startPromise;
    this.startPromise = this.startSession();
    return this.startPromise;
  }

  private async startSession(): Promise<void> {
    if (this.closed) throw new IkunaMcpError("The Ikuna MCP session has already closed.");
    const helperPath = this.options.helperPath ?? resolveHelperPath(await runtimeAssetsPath());
    if (!this.options.spawn) {
      try {
        await assertHelperReadable(helperPath);
      } catch {
        throw new IkunaMcpError(HELPER_MISSING_MESSAGE, HELPER_MISSING_CODE);
      }
    }
    const execPath = this.options.execPath ?? process.execPath;
    const launch = helperLaunchArgs(execPath, helperPath);
    const spawnFn: SpawnFn = this.options.spawn ?? ((command, args, options) => spawn(command, args, options));
    if (this.closed) throw new IkunaMcpError("The Ikuna MCP session has already closed.");
    const child = spawnFn(launch.command, launch.args, { stdio: ["pipe", "pipe", "pipe"] });
    this.child = child;
    attachCappedLineReader(
      child.stdout,
      (line) => this.receive(line),
      () => {
        this.failAll(new IkunaMcpError("Ikuna could not complete the request.", OVERSIZE_CODE));
        void this.close();
      },
    );
    child.stderr.on("data", (chunk: Buffer) => {
      this.stderr = `${this.stderr}${chunk.toString()}`.slice(-4_000);
    });
    child.stdin.on("error", (error) => {
      if (this.closed) return;
      this.failAll(new IkunaMcpError(`Could not write to the Ikuna helper: ${error.message}`));
      void this.close();
    });
    child.on("error", (error: Error) => {
      if (this.closed) return;
      this.failAll(new IkunaMcpError(`Could not start the Ikuna helper: ${error.message}`));
      void this.close();
    });
    child.once("close", (code) => {
      this.child = null;
      if (!this.closed) {
        const detail = prefixStripHelperOutput(this.stderr);
        this.failAll(new IkunaMcpError(detail || `The Ikuna helper exited unexpectedly (exit ${code ?? "unknown"}).`));
      }
    });

    const initialize = await this.rawRequest("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "ikuna-raycast", version: "0.1.0" },
    });
    if (initialize.error || !initialize.result) {
      throw new IkunaMcpError(initialize.error?.message ?? "Ikuna MCP initialization failed.");
    }
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  }

  private rawRequest(method: string, params: JsonObject): Promise<JsonRpcResponse> {
    if (!this.child) throw new IkunaMcpError("Could not start the Ikuna helper.");
    const id = this.nextRequestID++;
    return this.send(id, JSON.stringify({ jsonrpc: "2.0", id, method, params }));
  }

  private send(id: number, payload: string): Promise<JsonRpcResponse> {
    return new Promise<JsonRpcResponse>((resolve, reject) => {
      let settled = false;
      const settle = (action: () => void) => {
        if (settled) return;
        settled = true;
        action();
      };
      const timeoutMs = this.options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
      const timeout = setTimeout(() => {
        settle(() => {
          const timeoutError = new IkunaMcpError(formatTimeoutMessage(this.stderr), TIMEOUT_CODE);
          reject(timeoutError);
          this.failAll(timeoutError);
          void this.close();
        });
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (response) => settle(() => resolve(response)),
        reject: (error) => settle(() => reject(error)),
        timeout,
      });
      this.child?.stdin.write(`${payload}\n`);
    });
  }

  private receive(line: string): void {
    let response: JsonRpcResponse;
    try {
      response = JSON.parse(line) as JsonRpcResponse;
    } catch {
      this.failAll(new IkunaMcpError("The Ikuna helper returned malformed JSON-RPC."));
      void this.close();
      return;
    }
    if (response.method === "notifications/ikuna/stdoutLineTooLarge") {
      this.failAll(new IkunaMcpError("Ikuna could not complete the request.", OVERSIZE_CODE));
      void this.close();
      return;
    }
    if (typeof response.id !== "number") return;
    const pending = this.pending.get(response.id);
    if (!pending) return;
    this.pending.delete(response.id);
    clearTimeout(pending.timeout);
    pending.resolve(response);
  }

  private failAll(error: Error): void {
    for (const { reject, timeout } of this.pending.values()) {
      clearTimeout(timeout);
      reject(error);
    }
    this.pending.clear();
  }
}

async function runtimeAssetsPath(): Promise<string> {
  try {
    const api = await import("@raycast/api");
    if (typeof api.environment?.assetsPath === "string" && api.environment.assetsPath.length > 0) {
      return api.environment.assetsPath;
    }
  } catch {
    // Unit tests and other non-Raycast hosts fall back to the extension assets folder.
  }
  if (typeof __dirname === "string") {
    return join(__dirname, "..", "assets");
  }
  return join(process.cwd(), "assets");
}

function toolPayload(result: JsonObject): unknown {
  if (result.structuredContent && typeof result.structuredContent === "object") return result.structuredContent;
  const content = result.content;
  if (Array.isArray(content)) {
    const text = content.find(
      (item) => typeof item === "object" && item !== null && (item as JsonObject).type === "text",
    ) as JsonObject | undefined;
    if (typeof text?.text === "string") {
      try {
        return JSON.parse(text.text) as unknown;
      } catch {
        return { message: text.text };
      }
    }
  }
  return result;
}

export type IkunaControlAction =
  | "start"
  | "stop"
  | "save"
  | "create"
  | "edit"
  | "dashboard"
  | "restore_last"
  | "start_deep_work"
  | "pause_tracking"
  | "resume_tracking";

export interface IkunaSummary {
  id: string;
  name: string;
  subtitle?: string;
  isActive: boolean;
}

export interface IkunaList {
  ikunas: IkunaSummary[];
  activeIkuna?: IkunaSummary | null;
}

export interface TodayActivityData {
  localDate: string;
  isLive?: boolean;
  trackingEnabled?: boolean;
  activeSeconds: number;
  deepWorkSeconds: number;
  contextSwitchCount: number;
  focusScore?: number | null;
  topApplications?: Array<{
    applicationName: string;
    activeSeconds: number;
    bundleIdentifier?: string;
  }>;
  focusBlocks?: Array<{
    startedAt: string;
    endedAt: string;
    activeSeconds: number;
    primaryApplication?: string;
    ikunaName?: string;
  }>;
  workSessions?: Array<{
    startedAt: string;
    endedAt: string;
    activeSeconds: number;
    primaryApplication?: string;
    ikunaName?: string;
  }>;
}

export interface ActivitySummaryResponse {
  summary?: TodayActivityData;
}

export interface ActivityRangeResponse {
  range?: {
    startDate?: string;
    endDate?: string;
    days?: TodayActivityData[];
  };
  days?: TodayActivityData[];
}

export interface ProductivityTrendsResponse {
  metrics?: Array<{
    metric: string;
    currentValue: number;
    previousValue: number;
    changePercentage?: number;
  }>;
}

export interface ControlResult {
  status?: string;
  message?: string;
  warnings?: string[];
}
