import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline";
import { getServBayAppPath, getServBayPaths } from "./servbay";

const execFileAsync = promisify(execFile);

const REQUEST_TIMEOUT_MS = 30_000;
const INSTALL_TIMEOUT_MS = 10 * 60_000;
const BRIDGE_STOPPED_MESSAGE =
  "The ServBay MCP bridge stopped unexpectedly. Reopen or update ServBay, then try again.";

function getMcpBin(): string {
  return path.join(getServBayAppPath(), "Contents", "Library", "servbay-mcp");
}

function isBridgeReady(): boolean {
  const { tmp } = getServBayPaths();
  const bridgeSocket = path.join(tmp, "socks", "servbay-bridge.sock");
  const bridgeToken = path.join(tmp, "servbay-bridge.token");
  try {
    return fs.existsSync(bridgeSocket) && fs.existsSync(bridgeToken);
  } catch {
    return false;
  }
}

async function ensureServBayBridge(): Promise<void> {
  const mcpBin = getMcpBin();
  if (!fs.existsSync(mcpBin)) {
    throw new Error(
      `ServBay.app was not found at ${getServBayAppPath()}. Set ServBay App Path in Extension Preferences.`,
    );
  }
  if (isBridgeReady()) return;

  await execFileAsync("/usr/bin/open", ["-g", getServBayAppPath()], {
    timeout: 5000,
  });
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    if (isBridgeReady()) return;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(
    "ServBay MCP bridge did not become ready in time. Please open ServBay once.",
  );
}

export class ServBayMcpSession {
  private proc: ReturnType<typeof spawn> | null = null;
  private rl: readline.Interface | null = null;
  private reqId = 0;
  private pending = new Map<
    number,
    { resolve: (val: unknown) => void; reject: (err: Error) => void }
  >();

  async connect(): Promise<void> {
    await ensureServBayBridge();

    this.proc = spawn(getMcpBin(), [], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    // An unhandled "error" event (such as write EPIPE) would crash the command.
    this.proc.on("error", () => this.failPending());
    this.proc.on("exit", () => this.failPending());
    this.proc.stdin?.on("error", () => this.failPending());

    if (!this.proc.stdout || !this.proc.stdin) {
      throw new Error("Failed to open stdio pipes to servbay-mcp.");
    }

    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.rl.on("line", (line) => {
      try {
        const msg = JSON.parse(line);
        if (typeof msg.id === "number" && this.pending.has(msg.id)) {
          const waiter = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          if (msg.error) {
            waiter.reject(
              new Error(msg.error.message || JSON.stringify(msg.error)),
            );
          } else {
            waiter.resolve(msg.result);
          }
        }
      } catch {
        // Ignore non-JSON lines.
      }
    });

    try {
      await this.request("initialize", {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "raycast-servbay", version: "1.0.0" },
      });
    } catch (error) {
      this.close();
      throw error;
    }
    this.notify("notifications/initialized");
  }

  private failPending(): void {
    for (const waiter of this.pending.values()) {
      waiter.reject(new Error(BRIDGE_STOPPED_MESSAGE));
    }
    this.pending.clear();
  }

  private notify(method: string, params?: Record<string, unknown>): void {
    if (!this.proc?.stdin) return;
    this.proc.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        method,
        ...(params ? { params } : {}),
      }) + "\n",
    );
  }

  private request(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<unknown> {
    if (!this.proc?.stdin?.writable) {
      return Promise.reject(new Error(BRIDGE_STOPPED_MESSAGE));
    }
    this.reqId += 1;
    const id = this.reqId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`ServBay did not respond to ${method} in time.`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.proc!.stdin!.write(
        JSON.stringify({ jsonrpc: "2.0", id, method, params: params ?? {} }) +
          "\n",
      );
    });
  }

  async callTool<T = Record<string, unknown>>(
    name: string,
    args: Record<string, unknown> = {},
    timeoutMs?: number,
  ): Promise<T> {
    const res = (await this.request(
      "tools/call",
      { name, arguments: args },
      timeoutMs,
    )) as {
      content?: { type: string; text: string }[];
      isError?: boolean;
    };
    const text = res?.content?.[0]?.text ?? "{}";
    if (res?.isError) {
      throw new Error(text);
    }
    return JSON.parse(text) as T;
  }

  close(): void {
    this.rl?.close();
    this.proc?.kill();
    this.proc = null;
  }
}

export interface PackageUpdateSummary {
  updated: { name: string; oldVersion: string; newVersion: string }[];
  unchangedCount: number;
  failed: string[];
}

export async function updateAllPackagesViaMcp(
  onProgress?: (pkgName: string) => void,
): Promise<PackageUpdateSummary> {
  const mcp = new ServBayMcpSession();
  await mcp.connect();
  try {
    const installedRes = await mcp.callTool<{
      packages: {
        name: string;
        majorVersion: string;
        version: string;
        isEnabled: boolean;
      }[];
    }>("list_installed_packages");
    const availRes = await mcp.callTool<{
      packages: { name: string; versions: string[] }[];
    }>("list_available_packages");

    const availMap = new Map<string, Set<string>>();
    for (const a of availRes.packages ?? []) {
      availMap.set(a.name, new Set((a.versions ?? []).map(String)));
    }

    const updated: { name: string; oldVersion: string; newVersion: string }[] =
      [];
    let unchangedCount = 0;
    const failed: string[] = [];

    for (const pkg of installedRes.packages ?? []) {
      const supported = availMap.get(pkg.name);
      if (!supported || !supported.has(String(pkg.majorVersion))) continue;
      if (pkg.name === "servbay-scripts") continue;

      onProgress?.(pkg.name);
      try {
        const res = await mcp.callTool<{ ok?: boolean; version?: string }>(
          "install_package",
          {
            name: pkg.name,
            major_version: String(pkg.majorVersion),
          },
          INSTALL_TIMEOUT_MS,
        );
        if (res.ok && res.version && res.version !== pkg.version) {
          updated.push({
            name: pkg.name,
            oldVersion: pkg.version,
            newVersion: res.version,
          });
        } else {
          unchangedCount += 1;
        }
        if (!pkg.isEnabled) {
          await mcp
            .callTool("disable_package", { name: pkg.name })
            .catch(() => undefined);
        }
      } catch {
        failed.push(pkg.name);
      }
    }

    return { updated, unchangedCount, failed };
  } finally {
    mcp.close();
  }
}

export async function createDatabaseViaMcp(
  engine: "mysql" | "postgresql",
  dbName: string,
): Promise<void> {
  const mcp = new ServBayMcpSession();
  await mcp.connect();
  try {
    await mcp.callTool("create_database", {
      engine,
      name: dbName,
    });
  } finally {
    mcp.close();
  }
}

export async function uninstallPackageViaMcp(
  packageName: string,
): Promise<void> {
  const mcp = new ServBayMcpSession();
  await mcp.connect();
  try {
    const first = await mcp.callTool<{
      ok?: boolean;
      confirmationToken?: string;
      confirmation_token?: string;
    }>("uninstall_package", {
      name: packageName,
    });

    const token = first.confirmationToken ?? first.confirmation_token;
    if (token) {
      await mcp.callTool("uninstall_package", {
        name: packageName,
        confirmation_token: token,
      });
    }
  } finally {
    mcp.close();
  }
}

interface ConfirmationResponse {
  confirmationToken?: string;
  confirmation_token?: string;
  needsConfirmation?: boolean;
}

async function callWithConfirmation<T = Record<string, unknown>>(
  mcp: ServBayMcpSession,
  tool: string,
  args: Record<string, unknown>,
): Promise<T> {
  const first = await mcp.callTool<T & ConfirmationResponse>(tool, args);
  const token = first.confirmationToken ?? first.confirmation_token;
  if (!token) return first;
  return mcp.callTool<T>(tool, { ...args, confirmation_token: token });
}

async function withMcp<T>(
  fn: (mcp: ServBayMcpSession) => Promise<T>,
): Promise<T> {
  const mcp = new ServBayMcpSession();
  await mcp.connect();
  try {
    return await fn(mcp);
  } finally {
    mcp.close();
  }
}

export const BACKUP_CATEGORIES = [
  "config",
  "websites",
  "ssl",
  "mysql",
  "mariadb",
  "postgresql",
] as const;
export type BackupCategory = (typeof BACKUP_CATEGORIES)[number];

export interface BackupInfo {
  id: string;
  category: string;
  createdAt: string;
  path: string;
  size: string;
}

export interface BackupSchedule {
  enabled: boolean;
  cron: string;
  everyPeriod?: string;
  retention?: number;
}

export async function listBackupsViaMcp(): Promise<{
  backups: BackupInfo[];
  schedule: BackupSchedule | null;
}> {
  return withMcp(async (mcp) => {
    const [list, schedule] = await Promise.all([
      mcp.callTool<{ backups?: BackupInfo[] }>("list_backups"),
      mcp.callTool<BackupSchedule>("get_backup_schedule").catch(() => null),
    ]);
    return { backups: list.backups ?? [], schedule };
  });
}

export async function createBackupViaMcp(
  category: BackupCategory,
): Promise<void> {
  await withMcp((mcp) =>
    callWithConfirmation(mcp, "create_backup", { category }),
  );
}

export async function restoreBackupViaMcp(backupId: string): Promise<void> {
  await withMcp((mcp) =>
    callWithConfirmation(mcp, "restore_backup", { backup_id: backupId }),
  );
}

export interface WebsiteInfo {
  name: string;
  domains: string[];
  enabled: boolean;
  type: string;
  server?: string;
  phpVersion?: string;
  rootPath?: string;
  ssl: boolean;
  httpPort?: number;
  httpsPort?: number;
  starred?: boolean;
}

export async function listWebsitesViaMcp(): Promise<WebsiteInfo[]> {
  return withMcp(async (mcp) => {
    const res = await mcp.callTool<{ websites?: WebsiteInfo[] }>(
      "list_websites",
    );
    return res.websites ?? [];
  });
}

export async function setWebsiteEnabledViaMcp(
  name: string,
  enabled: boolean,
): Promise<void> {
  await withMcp((mcp) =>
    mcp.callTool("set_website_enabled", { name, enabled }),
  );
}

export async function deleteWebsiteViaMcp(name: string): Promise<void> {
  await withMcp((mcp) =>
    callWithConfirmation(mcp, "delete_website", { name, keep_files: true }),
  );
}

export interface DiagnosticCheck {
  scope: string;
  name: string;
  ok: boolean;
  detail: string;
}

// The "user" scope holds account UUID and email, so it is never requested.
export async function runDiagnosticsViaMcp(): Promise<DiagnosticCheck[]> {
  return withMcp(async (mcp) => {
    const res = await mcp.callTool<{ checks?: DiagnosticCheck[] }>(
      "run_diagnostics",
    );
    return (res.checks ?? []).filter(
      (c) =>
        c.scope !== "user" && !/^[─\s]+$/.test(c.name.split(" / ").pop() ?? ""),
    );
  });
}
