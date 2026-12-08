import { runAppleScript } from "@raycast/utils";
import { execFile, execFileSync } from "node:child_process";
import { userInfo } from "node:os";
import { promisify } from "node:util";
import { Connection } from "./types/connection";

// Tunnelblick reports "EXITING" for disconnected configurations, "CONNECTED" once a connection is up and
// "DISCONNECTING" while tearing one down (observed with Tunnelblick 10, not listed in its dictionary). Every
// other value is an intermediate step towards a connection (e.g. "WAIT", "AUTH").
export const CONNECTED = "CONNECTED";
export const DISCONNECTING = "DISCONNECTING";
export const DISCONNECTED = "EXITING";

const BUNDLE_ID = "net.tunnelblick.tunnelblick";

const execFileAsync = promisify(execFile);

// Don't kill a command while Tunnelblick shows a prompt.
const COMMAND_TIMEOUT_MS = 90_000;

export function isTransitional(state: string): boolean {
  return state !== CONNECTED && state !== DISCONNECTED;
}

/**
 * A quick synchronous check (about 10 ms), only for deciding what to show before the first load. Everything else
 * relies on what Tunnelblick reports.
 */
export function isTunnelblickProcessRunning(): boolean {
  try {
    execFileSync("/usr/bin/pgrep", ["-x", "-q", "-U", String(userInfo().uid), "Tunnelblick"]);
    return true;
  } catch {
    return false;
  }
}

let lastLaunch: Promise<void> = Promise.resolve();

/**
 * Starts Tunnelblick in the background, the way a login item does, unless it is already running. Launches run one
 * after another, so a second one finds Tunnelblick running: opening Tunnelblick while it runs or starts counts as
 * a reopen, and Tunnelblick answers a reopen by showing its "VPN Details" window.
 */
export function launchTunnelblick(): Promise<void> {
  const launch = lastLaunch.then(async () => {
    try {
      const isRunning = await runAppleScript(`return application id "${BUNDLE_ID}" is running`);
      if (isRunning !== "true") {
        await execFileAsync("/usr/bin/open", ["-g", "-b", BUNDLE_ID]);
      }
    } catch (error) {
      throw new Error("Couldn't launch Tunnelblick. Make sure it is installed.", { cause: error });
    }
  });
  lastLaunch = launch.catch(() => undefined);
  return launch;
}

/** Brings up Tunnelblick's "VPN Details" window, with the log of each configuration. */
export async function showVpnDetails(): Promise<void> {
  // Opening Tunnelblick while it runs makes it show the window.
  await execFileAsync("/usr/bin/open", ["-b", BUNDLE_ID]);
}

/**
 * Returns `undefined` when Tunnelblick isn't running. Unlike the commands below, this never launches it, so
 * refreshing the list can't bring back a Tunnelblick that was just quit.
 */
export async function getConnections({ timeout }: { timeout?: number } = {}): Promise<Connection[] | undefined> {
  try {
    // JavaScript for Automation hands the list over as JSON. Each property is read for every configuration at
    // once, which is faster than going through the configurations one by one. Unlike in Tunnelblick's
    // dictionary, the byte counters are spelled `bytesin` and `bytesout` here.
    const output = await runAppleScript(
      `
      const app = Application("${BUNDLE_ID}");
      function read() {
        const configurations = app.configurations;
        const names = configurations.name();
        const states = configurations.state();
        const bytesIn = configurations.bytesin();
        const bytesOut = configurations.bytesout();
        return names.map((name, i) => ({
          name,
          status: states[i],
          bytesIn: Number(bytesIn[i]),
          bytesOut: Number(bytesOut[i]),
        }));
      }
      JSON.stringify(app.running() ? read() : null);
    `,
      { language: "JavaScript", timeout },
    );
    return JSON.parse(output) ?? undefined;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Couldn't read Tunnelblick's configurations. ${reason}`, { cause: error });
  }
}

/**
 * Asks Tunnelblick to connect or disconnect. Tunnelblick only starts the change here; callers have to watch
 * the configuration's state to know when it is done.
 */
export async function sendCommand(command: "connect" | "disconnect", name: string): Promise<void> {
  await runAppleScript(
    `
      on run argv
        tell application "Tunnelblick" to return ${command} (item 1 of argv)
      end run
    `,
    [name],
    { timeout: COMMAND_TIMEOUT_MS },
  );
}

export async function disconnectAll(): Promise<void> {
  await runAppleScript(`tell application "Tunnelblick" to disconnect all`, { timeout: COMMAND_TIMEOUT_MS });
}
