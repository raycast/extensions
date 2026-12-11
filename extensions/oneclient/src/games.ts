import { Alert, confirmAlert, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { executeSQL, showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { requireOneClient } from "./oneclient";
import { databasePath } from "./paths";

export interface Game {
  name: string;
  folder_name: string;
  mc_version: string;
  pid: number;
  pid_started_at: number;
}

const run = promisify(execFile);

/** When the process started, in Unix seconds. Throws if there is no such process. */
async function startTime(pid: number) {
  if (process.platform === "win32") {
    const script = `[DateTimeOffset]::new((Get-Process -Id ${pid} -ErrorAction Stop).StartTime).ToUnixTimeSeconds()`;
    return Number((await run("powershell", ["-NoProfile", "-Command", script])).stdout);
  }
  const { stdout } = await run("/bin/ps", ["-o", "lstart=", "-p", String(pid)], { env: { LC_ALL: "C" } });
  return Date.parse(stdout.trim()) / 1000;
}

/** A process id gets reused after a game exits, so the start time has to match too. */
async function isRunning({ pid, pid_started_at }: Game) {
  try {
    return Math.abs((await startTime(pid)) - pid_started_at) <= 1;
  } catch {
    return false;
  }
}

export async function getRunning() {
  await requireOneClient();
  const games = await executeSQL<Game>(
    databasePath(),
    `SELECT c.name, c.folder_name, c.mc_version, s.pid, s.pid_started_at
     FROM game_sessions s JOIN clusters c ON c.id = s.cluster_id
     WHERE s.ended_at IS NULL AND s.pid IS NOT NULL AND s.pid_started_at IS NOT NULL ORDER BY s.started_at DESC`,
  );
  const alive = await Promise.all(games.map(isRunning));
  return games.filter((_, i) => alive[i]);
}

async function exits(game: Game) {
  for (let i = 0; i < 20; i++) {
    if (!(await isRunning(game))) return true;
    await setTimeout(250);
  }
  return false;
}

export async function stop(game: Game) {
  const { skipConfirm } = getPreferenceValues<Preferences>();
  if (!skipConfirm) {
    const confirmed = await confirmAlert({
      title: `Stop ${game.name}?`,
      message: "Unsaved progress may be lost.",
      primaryAction: { title: "Stop", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: `Stopping ${game.name}` });
  try {
    // Checked again because the list may have been open for a while.
    if (await isRunning(game)) {
      process.kill(game.pid, "SIGTERM");
      if (!(await exits(game))) {
        toast.title = `Force stopping ${game.name}`;
        process.kill(game.pid, "SIGKILL");
        if (!(await exits(game))) throw new Error("It is still running");
      }
    }
    toast.style = Toast.Style.Success;
    toast.title = `Stopped ${game.name}`;
  } catch (error) {
    await showFailureToast(error, { title: `Could not stop ${game.name}` });
  }
}
