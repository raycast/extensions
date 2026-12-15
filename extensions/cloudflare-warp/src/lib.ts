import { environment, getPreferenceValues, launchCommand, LaunchType, showHUD, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { connectionAction, parseStatus } from "./parse";
import { VirtualNetwork, VNetResult } from "./types";

const execute = promisify(execFile);
export const cliPath =
  getPreferenceValues<Preferences>().wrapCliPath?.trim() ||
  "/Applications/Cloudflare WARP.app/Contents/Resources/warp-cli";

export async function runCli(args: string[], timeout = 10_000) {
  try {
    const { stdout, stderr } = await execute(cliPath, args, { timeout, maxBuffer: 8 * 1024 * 1024 });
    return (args[0] === "-j" ? stdout : [stdout, stderr].filter(Boolean).join("\n")).trim();
  } catch (error) {
    // Node's default message includes all arguments, which can contain secrets.
    const { code, killed, stderr, stdout } = error as {
      code?: string;
      killed?: boolean;
      stderr?: string;
      stdout?: string;
    };
    if (code === "ENOENT") throw new Error("Check the warp-cli path in extension preferences");
    if (killed) throw new Error("warp-cli timed out or exceeded the output limit");
    const output = stderr?.trim() || stdout?.trim();
    let message = output;
    if (output?.startsWith("{")) {
      try {
        message = JSON.parse(output).error ?? output;
      } catch {
        /* Plain CLI diagnostic */
      }
    }
    throw new Error(message || `warp-cli failed (${code})`);
  }
}

export async function json<T>(...args: string[]): Promise<T> {
  const result = JSON.parse(await runCli(["-j", ...args]));
  if (result?.error) throw new Error(result.error);
  return result;
}

export async function getWarpStatus() {
  return parseStatus(await json("status"));
}

export async function change(...args: string[]) {
  const { status } = await json<{ status: string }>(...args);
  if (status !== "Success") throw new Error(`Unexpected response to ${args[0]}`);
}

async function waitForStatus(target: string) {
  // The daemon acknowledges a request before the tunnel has settled.
  for (const ms of [0, 250, 500, 1000, 1500, 2000]) {
    if (ms) await delay(ms);
    const state = await getWarpStatus().catch(() => {});
    if (!state) break;
    if (state.status === target) return true;
  }
  return false;
}

async function refreshMenu() {
  // Actions inside the menu already refresh their own React state.
  if (environment.commandName === "warp-menu") return true;
  try {
    await launchCommand({ name: "warp-menu", type: LaunchType.Background });
    return true;
  } catch {
    // Raycast rejects launches of disabled commands.
    return false;
  }
}

export async function requestConnection(action?: "connect" | "disconnect") {
  let message: string;
  try {
    const current = await getWarpStatus().catch(() => {});
    if (!action) {
      if (!current) throw new Error("Cannot read WARP status");
      action = connectionAction(current.status);
      if (!action) throw new Error(`Cannot toggle while status is ${current.status}`);
    }
    const target = action === "connect" ? "Connected" : "Disconnected";
    if (current?.status === target) {
      message = `Already ${target.toLowerCase()}`;
    } else {
      await change(action);
      message = action === "connect" ? "Connection requested" : "Disconnection requested";
      if (await waitForStatus(target)) message = target;
    }
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "WARP connection request failed", message: String(error) });
    return;
  }
  const refreshed = await refreshMenu();
  if (!refreshed && action === "connect") {
    message += " · Check WARP Menu Bar in Raycast Settings → Extensions";
  }
  await showHUD(message);
}

export async function getVirtualNetworks(): Promise<VirtualNetwork[]> {
  const { active_vnet_id, virtual_networks } = await json<VNetResult>("vnet");
  return virtual_networks.map((network) => ({ ...network, active: network.id === active_vnet_id }));
}

export async function getMDMProfiles() {
  return json<{ available: string[]; active: string }>("mdm", "get-configs");
}

async function runCommandWithReconnect(...args: string[]) {
  try {
    const { status } = await getWarpStatus();
    if (status !== "Connected" && status !== "Disconnected") return false;
    const reconnect = status === "Connected";
    if (reconnect) await change("disconnect");
    try {
      await change(...args);
    } finally {
      if (reconnect) await change("connect");
    }
    return true;
  } catch {
    return false;
  }
}

export function switchVirtualNetwork(id: string) {
  return runCommandWithReconnect("vnet", id);
}
export function setMDMProfile(profile: string) {
  return runCommandWithReconnect("mdm", "set-config", profile);
}
