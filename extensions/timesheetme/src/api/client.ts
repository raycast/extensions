/**
 * TimesheetMe local API client. Plain Node (no @raycast/api import), so it also runs outside Raycast.
 *
 * Contract (generic, shared by every local client): TimesheetMe/docs/LOCAL-AUTOMATION-API.md. The app writes <userData>/local-api.json (port and a
 * reduced-scope token) while Integrations > Automation is on; the backend only answers on 127.0.0.1.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  CaptureStatus,
  CloseDayResult,
  ConnectionInfo,
  Customer,
  DisplayContext,
  FocusStatus,
  HoursSummary,
  NewEntry,
  Project,
  Timesheet,
} from "./types";

export type TsmErrorKind =
  | "not-running" // no connection file, dead pid or nothing listening
  | "connection-file" // the Connection File preference points to a file that can't be used
  | "disabled" // local automation turned off in the app
  | "forbidden" // route outside the integration scope: a bug of the extension
  | "plan" // PRO feature on the FREE plan
  | "starting" // backend still starting
  | "http"; // anything else

export class TsmError extends Error {
  constructor(
    public readonly kind: TsmErrorKind,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "TsmError";
  }
}

const FILE_NAME = "local-api.json";

const expandHome = (file: string) => file.trim().replace(/^~(?=\/|$)/, os.homedir());

/** Where the app writes the connection file (default locations, most likely first). */
export function candidateConnectionFiles(): string[] {
  const home = os.homedir();
  const files: string[] = [];
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    files.push(path.join(appData, "TimesheetMe", FILE_NAME));
  } else {
    // Website build (and dev builds)
    files.push(path.join(home, "Library", "Application Support", "TimesheetMe", FILE_NAME));
    // Mac App Store build: sandbox container (macOS may ask once to allow Raycast to read another app's data)
    files.push(
      path.join(
        home,
        "Library",
        "Containers",
        "com.timesheetme.app",
        "Data",
        "Library",
        "Application Support",
        "TimesheetMe",
        FILE_NAME,
      ),
    );
  }
  return files;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to someone else
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

type ReadResult = { connection: ConnectionInfo } | { problem: string };

function readConnection(file: string): ReadResult {
  let data: Partial<ConnectionInfo> & { version?: unknown };
  try {
    data = JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return { problem: `${file} does not exist (TimesheetMe not running, or automation off)` };
    if (code === "EACCES" || code === "EPERM") return { problem: `Raycast is not allowed to read ${file}` };
    return { problem: `${file} can't be read: ${(error as Error).message}` };
  }
  if (data?.version !== 1 || typeof data.port !== "number" || typeof data.token !== "string")
    return { problem: `${file} is not a TimesheetMe connection file` };
  if (typeof data.pid === "number" && !isAlive(data.pid))
    return { problem: `${file} was written by a TimesheetMe that is no longer running` };
  return { connection: { ...(data as ConnectionInfo), file } };
}

/**
 * The connection of the running app. With `customPath` (the Connection File preference) only that file is used,
 * and a file that can't be used is an error, never a silent fallback to the default locations. Otherwise the
 * most recent of the default files.
 */
export function findConnection(customPath?: string): ConnectionInfo | null {
  if (customPath && customPath.trim()) {
    const result = readConnection(expandHome(customPath));
    if ("problem" in result) throw new TsmError("connection-file", result.problem);
    return result.connection;
  }
  const found = candidateConnectionFiles()
    .map(readConnection)
    .flatMap((r) => ("connection" in r ? [r.connection] : []));
  if (found.length === 0) return null;
  found.sort((a, b) => (b.startedAt || "").localeCompare(a.startedAt || ""));
  return found[0];
}

/** True when fetch failed before the request reached the app (nothing listening), so sending it again is safe. */
function failedBeforeSending(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string } })?.cause;
  return cause?.code === "ECONNREFUSED";
}

export interface ClientOptions {
  /** Sent as X-Client-Name: the app lists the clients that used local automation */
  clientName?: string;
  /** Custom connection file (extension preference) */
  connectionFile?: string;
  /** Overrides discovery (tests) */
  connection?: ConnectionInfo;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class TimesheetMeClient {
  private connection: ConnectionInfo | null = null;

  constructor(private readonly options: ClientOptions = {}) {}

  private connect(force = false): ConnectionInfo {
    if (this.options.connection) return this.options.connection;
    if (!this.connection || force) this.connection = findConnection(this.options.connectionFile);
    if (!this.connection) {
      throw new TsmError("not-running", "TimesheetMe is not running, or local automation is turned off");
    }
    return this.connection;
  }

  async request<T>(method: string, pathname: string, body?: unknown): Promise<T> {
    let staleRetried = false;
    for (let attempt = 0; ; attempt++) {
      const conn = this.connect();
      let response: Response;
      try {
        response = await fetch(`http://127.0.0.1:${conn.port}${pathname}`, {
          method,
          headers: {
            "X-Api-Token": conn.token,
            "X-Client-Name": this.options.clientName || "Raycast",
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(method === "GET" ? 10_000 : 60_000),
        });
      } catch (error) {
        // Nothing listening: the app quit (or crashed) since the file was written; read the file again once.
        // Writes are sent again only when they never reached the app: after a timeout or a dropped connection the
        // app may already have applied them (an entry added twice).
        if (!staleRetried && !this.options.connection && (method === "GET" || failedBeforeSending(error))) {
          staleRetried = true;
          this.connect(true);
          continue;
        }
        throw new TsmError("not-running", `TimesheetMe is not reachable (${(error as Error).message})`);
      }

      if (response.ok) {
        const text = await response.text();
        return (text ? JSON.parse(text) : null) as T;
      }

      let detail: { detail?: unknown; code?: string } = {};
      try {
        detail = (await response.json()) as typeof detail;
      } catch {
        /* no JSON body */
      }
      const message = typeof detail.detail === "string" ? detail.detail : `HTTP ${response.status}`;
      const code = detail.code ?? (detail.detail as { code?: string } | undefined)?.code;

      if (response.status === 401 && !staleRetried && !this.options.connection) {
        // A file from a previous launch: read it again once
        staleRetried = true;
        this.connect(true);
        continue;
      }
      if (response.status === 503 && attempt < 3) {
        await wait(1000 * (attempt + 1));
        continue;
      }
      if (response.status === 401) throw new TsmError("not-running", "The connection file is out of date", 401);
      if (response.status === 403 && code === "LOCAL_INTEGRATION_DISABLED")
        throw new TsmError("disabled", message, 403);
      if (response.status === 403) throw new TsmError("forbidden", message, 403);
      if (response.status === 402) {
        const planMessage =
          typeof detail.detail === "object" && detail.detail && "message" in detail.detail
            ? String((detail.detail as { message: unknown }).message)
            : "This feature needs TimesheetMe Pro";
        throw new TsmError("plan", planMessage, 402);
      }
      if (response.status === 503) throw new TsmError("starting", "TimesheetMe is still starting", 503);
      throw new TsmError("http", message, response.status);
    }
  }

  // ------------------------------------------------------------------------------------------------ reads
  getTimesheet = (date: string) => this.request<Timesheet | null>("GET", `/api/timesheets/date/${date}`);
  getTimesheets = (start: string, end: string) =>
    this.request<Timesheet[]>("GET", `/api/timesheets/date-range?start_date=${start}&end_date=${end}`);
  getHoursSummary = (date: string) => this.request<HoursSummary>("GET", `/api/timesheets/date/${date}/hours-summary`);
  getCaptureStatus = () => this.request<CaptureStatus>("GET", "/api/capture/status");
  getFocus = () => this.request<FocusStatus>("GET", "/api/projects/focus");
  getProjects = () => this.request<Project[]>("GET", "/api/projects/");
  getCustomers = () => this.request<Customer[]>("GET", "/api/customers/");
  getDisplayContext = () => this.request<DisplayContext>("GET", "/api/settings/display-context");

  // ---------------------------------------------------------------------------------------------- actions
  startCapture = () => this.request<unknown>("POST", "/api/capture/start");
  stopCapture = () => this.request<unknown>("POST", "/api/capture/stop");
  captureOutsideWorkHours = () => this.request<unknown>("POST", "/api/capture/override-work-hours");
  startFocus = async (projectId: string, minutes: number): Promise<FocusStatus | null> => {
    const result = await this.request<{ success?: boolean; error?: string; status?: FocusStatus }>(
      "POST",
      "/api/projects/focus",
      { project_id: projectId, duration_minutes: Math.max(1, Math.round(minutes)) },
    );
    if (result?.success === false) throw new TsmError("http", result.error || "Could not start focus");
    return result?.status ?? null;
  };
  endFocus = () => this.request<unknown>("POST", "/api/projects/focus/end");
  addEntry = (date: string, entry: NewEntry) =>
    this.request<unknown>("POST", `/api/timesheets/date/${date}/entry`, entry);
  setEntryStatus = (date: string, index: number, status: "DRAFT" | "VALIDATED") =>
    this.request<unknown>("PUT", `/api/timesheets/date/${date}/entry/${index}`, { status });
  /** Closing a day also stops capture (backend). autoValidateDrafts validates its draft entries first. */
  closeDay = (date: string, autoValidateDrafts = false) =>
    this.request<CloseDayResult>("POST", `/api/timesheets/date/${date}/close`, {
      auto_validate_drafts: autoValidateDrafts,
    });
  reopenDay = (date: string) => this.request<CloseDayResult>("POST", `/api/timesheets/date/${date}/reopen`);
}
