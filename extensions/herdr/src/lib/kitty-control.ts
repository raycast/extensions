import { readdir, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export interface KittyWindow {
  id: number;
  pid: number;
  foregroundPids: number[];
  title?: string;
}

interface KittyLsWindow {
  id?: number;
  pid?: number;
  title?: string;
  foreground_processes?: Array<{ pid?: number }>;
}

interface KittyLsTab {
  windows?: KittyLsWindow[];
}

interface KittyLsOsWindow {
  tabs?: KittyLsTab[];
}

/** Flatten `kitten @ ls --format json` into the windows Herdr can run in. */
export function parseKittyLs(output: string): KittyWindow[] {
  let data: unknown;
  try {
    data = JSON.parse(output);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const windows: KittyWindow[] = [];
  for (const osWindow of data as KittyLsOsWindow[]) {
    for (const tab of osWindow.tabs ?? []) {
      for (const window of tab.windows ?? []) {
        if (typeof window.id !== "number" || typeof window.pid !== "number") continue;
        windows.push({
          id: window.id,
          pid: window.pid,
          title: window.title,
          foregroundPids: (window.foreground_processes ?? [])
            .map((process) => process.pid)
            .filter((pid): pid is number => typeof pid === "number"),
        });
      }
    }
  }
  return windows;
}

/** The kitty window whose shell or foreground process is `pid`. */
export function findKittyWindowForPid(windows: KittyWindow[], pid: string): KittyWindow | undefined {
  const wanted = Number(pid);
  if (!Number.isInteger(wanted)) return undefined;
  return windows.find((window) => window.pid === wanted || window.foregroundPids.includes(wanted));
}

export function kittySocketDirs(home = homedir(), tmp = tmpdir()): string[] {
  return [...new Set([join(home, ".local", "state", "kitty"), "/tmp", tmp])];
}

/**
 * Kitty's remote-control sockets. `listen_on` appends the kitty pid unless the
 * configured path already contains `{kitty_pid}`, so a directory listing is
 * the reliable way to find instances started with the default configuration.
 */
export async function discoverKittySockets(
  options: { home?: string; tmp?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<string[]> {
  const sockets = new Set<string>();
  const listen = (options.env ?? process.env).KITTY_LISTEN_ON;
  if (listen?.startsWith("unix:")) sockets.add(listen.slice("unix:".length));
  for (const directory of kittySocketDirs(options.home, options.tmp)) {
    let entries: string[];
    try {
      entries = await readdir(directory);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.startsWith("kitty")) continue;
      const path = join(directory, entry);
      try {
        if ((await stat(path)).isSocket()) sockets.add(path);
      } catch {
        // The instance exited between readdir and stat.
      }
    }
  }
  return [...sockets];
}

function kittyCommandArgs(socket: string, command: string, args: string[]): string[] {
  return ["@", "--to", `unix:${socket}`, command, ...args];
}

export function buildKittySendKeyArgs(socket: string, windowId: number, keys: string[]): string[] {
  return kittyCommandArgs(socket, "send-key", ["--match", `id:${windowId}`, ...keys]);
}

export function buildKittySendTextArgs(socket: string, windowId: number, text: string): string[] {
  return kittyCommandArgs(socket, "send-text", ["--match", `id:${windowId}`, "--", text]);
}

export function buildKittyGetTextArgs(socket: string, windowId: number): string[] {
  return kittyCommandArgs(socket, "get-text", ["--match", `id:${windowId}`, "--extent", "screen"]);
}

export function buildKittyFocusWindowArgs(socket: string, windowId: number): string[] {
  return kittyCommandArgs(socket, "focus-window", ["--match", `id:${windowId}`]);
}
