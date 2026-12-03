import { LaunchType, launchCommand } from "@raycast/api";
import { execFile } from "child_process";
import { userInfo } from "os";
import { Station } from "../types/station";

/**
 * Headless VLC streams started by this extension.
 *
 * The extension launches VLC with `--intf dummy`, so the stream has no window and can only be
 * controlled from here. The process list is the source of truth for what is playing: a stream is
 * any VLC process whose command line has the dummy interface and a SomaFM URL. That also finds
 * streams started by older versions of the extension, which kept no record of them.
 */
export interface RunningStream {
  pid: number;
  streamUrl: string;
}

const SOMAFM_URL = /(https?:\/\/[^\s]*somafm\.com\/[^\s]+)/;
const STOP_TIMEOUT_MS = 2000;
const STOP_POLL_MS = 100;

export function parseRunningStreams(psOutput: string): RunningStream[] {
  const streams: RunningStream[] = [];

  for (const line of psOutput.split("\n")) {
    const match = line.trim().match(/^(\d+)\s+(.*)$/);
    if (!match) continue;

    const [, pid, command] = match;
    if (!/\bVLC\b/i.test(command) || !command.includes("--intf dummy")) continue;

    const url = command.match(SOMAFM_URL);
    if (!url) continue;

    streams.push({ pid: Number(pid), streamUrl: url[1] });
  }

  return streams;
}

function listProcesses(): Promise<string> {
  return new Promise((resolve, reject) => {
    // Only this user's processes (-x includes ones without a terminal, like VLC started from Raycast).
    // -ww: never truncate the command line, or the stream URL could be cut off.
    execFile("ps", ["-x", "-ww", "-U", String(userInfo().uid), "-o", "pid=,command="], (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
  });
}

export async function findRunningStreams(): Promise<RunningStream[]> {
  return parseRunningStreams(await listProcesses());
}

function signal(pid: number, sig: NodeJS.Signals): void {
  try {
    process.kill(pid, sig);
  } catch (error) {
    // The stream exiting on its own is fine; anything else (e.g. no permission) is a real failure.
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}

/**
 * Stops every headless SomaFM stream and waits for them to exit.
 * Returns how many streams were stopped.
 */
export async function stopPlayback(): Promise<number> {
  const streams = await findRunningStreams();
  if (streams.length === 0) return 0;

  const pids = new Set(streams.map((stream) => stream.pid));
  pids.forEach((pid) => signal(pid, "SIGTERM"));

  const deadline = Date.now() + STOP_TIMEOUT_MS;
  let remaining = streams;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, STOP_POLL_MS));
    remaining = (await findRunningStreams()).filter((stream) => pids.has(stream.pid));
    if (remaining.length === 0) return pids.size;
  }

  remaining.forEach((stream) => signal(stream.pid, "SIGKILL"));
  return pids.size;
}

export function findStationForStream(stations: Station[], streamUrl: string): Station | undefined {
  return stations.find((station) => station.playlists.some((playlist) => playlist.url === streamUrl));
}

/**
 * Re-renders the menu bar command so it shows the new playback state right away instead of at its
 * next scheduled refresh. Logs and carries on when that fails, e.g. when the menu bar command is
 * not enabled.
 */
export async function refreshMenuBar(): Promise<void> {
  try {
    await launchCommand({ name: "menu-bar-player", type: LaunchType.Background });
  } catch (error) {
    // Usually the menu bar command is not enabled; nothing to refresh.
    console.warn("Could not refresh the menu bar:", error);
  }
}
