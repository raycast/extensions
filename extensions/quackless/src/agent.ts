import { execFile } from "node:child_process";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export type Mode = "off" | "calls" | "always";

export interface Status {
  version: string;
  mode: Mode;
  micLock: boolean;
  menuIcon: boolean;
  openAtLogin: boolean;
  permission: "granted" | "denied" | "undecided" | "unavailable";
  protecting: boolean;
  callApps: string[];
  output?: string;
  input?: string;
  error?: string;
}

export class NotRunningError extends Error {
  constructor() {
    super("Quackless is not running");
  }
}

export class NotInstalledError extends Error {
  constructor() {
    super("Quackless is not installed");
  }
}

function socketPath() {
  return join(process.env.QUACKLESS_HOME ?? join(homedir(), "Library/Application Support/Quackless"), "agent.sock");
}

type Request = { mode?: Mode; micLock?: boolean; menuIcon?: boolean; openAtLogin?: boolean };

/** Checks every field the commands read. Another version of the app may answer in a different shape. */
function isStatus(value: unknown): value is Status {
  if (typeof value !== "object" || value === null) return false;
  const status = value as Record<string, unknown>;
  return (
    ["off", "calls", "always"].includes(status.mode as string) &&
    ["micLock", "menuIcon", "openAtLogin", "protecting"].every((key) => typeof status[key] === "boolean") &&
    typeof status.permission === "string" &&
    Array.isArray(status.callApps) &&
    status.callApps.every((id) => typeof id === "string")
  );
}

/** Sends one request to the Quackless app. An empty request only reads the status. */
export function send(request: Request = {}): Promise<Status> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath());
    let reply = "";
    socket.setEncoding("utf8");
    socket.setTimeout(3000, () => socket.destroy(new Error("Quackless did not answer")));
    socket.on("connect", () => socket.write(JSON.stringify(request) + "\n"));
    socket.on("data", (chunk) => (reply += chunk));
    socket.on("error", (error: NodeJS.ErrnoException) =>
      reject(error.code === "ENOENT" || error.code === "ECONNREFUSED" ? new NotRunningError() : error),
    );
    socket.on("end", () => {
      try {
        const status = JSON.parse(reply);
        if (status?.invalid) reject(new Error(status.invalid));
        else if (isStatus(status)) resolve(status);
        else reject(new Error("Quackless and this extension do not match. Update both to the latest version."));
      } catch {
        reject(new Error("Quackless sent an unreadable answer"));
      }
    });
  });
}

/** Opens the app in the background. macOS does not know a Homebrew copy until it has been opened once. */
async function openApp() {
  const homebrew = ["/opt/homebrew", "/usr/local"].map((prefix) => `${prefix}/opt/quackless/Quackless.app`);
  for (const target of [["-b", "io.github.yosofbadr.quackless"], ...homebrew.map((path) => [path])]) {
    try {
      await promisify(execFile)("/usr/bin/open", ["-g", ...target]);
      return;
    } catch {
      // Try the next place.
    }
  }
  throw new NotInstalledError();
}

/** Sends one request, opening the Quackless app first if it is not running. */
export async function sendOrOpen(request: Request = {}, open = openApp): Promise<Status> {
  try {
    return await send(request);
  } catch (error) {
    if (!(error instanceof NotRunningError)) throw error;
  }
  try {
    await open();
  } catch {
    throw new NotInstalledError();
  }
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      return await send(request);
    } catch (error) {
      if (!(error instanceof NotRunningError) || Date.now() > deadline) throw error;
      await new Promise((done) => setTimeout(done, 100));
    }
  }
}
