import { Alert, confirmAlert, getPreferenceValues, openExtensionPreferences, showToast, Toast } from "@raycast/api";
import { executeSQL, runPowerShellScript, showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { cluster, isUnusable, oneclient } from "./cli";
import { requireOneClient } from "./oneclient";
import { databasePath } from "./paths";

export interface Game {
  id: number;
  name: string;
  pid: number;
  pid_started_at: number;
  unknown?: boolean;
}

const run = promisify(execFile);

async function startTime(pid: number) {
  if (process.platform === "win32") {
    const script = `$p = Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue
      if ($p) { [DateTimeOffset]::new($p.StartTime).ToUnixTimeSeconds() }`;
    const time = (await runPowerShellScript(script)).trim();
    return time ? Number(time) : undefined;
  }
  try {
    const { stdout } = await run("/bin/ps", ["-o", "lstart=", "-p", String(pid)], { env: { LC_ALL: "C", TZ: "UTC" } });
    return Date.parse(`${stdout.trim()} UTC`) / 1000;
  } catch (error) {
    if ((error as { code?: unknown }).code === 1) return undefined;
    throw error;
  }
}

async function isRunning({ pid, pid_started_at }: Game) {
  const time = await startTime(pid);
  return time !== undefined && Math.abs(time - pid_started_at) <= 1;
}

export async function getRunning(): Promise<Game[]> {
  await requireOneClient();
  const games = await executeSQL<Game>(
    databasePath(),
    `SELECT c.id, c.name, s.pid, s.pid_started_at FROM game_sessions s JOIN clusters c ON c.id = s.cluster_id
     WHERE s.ended_at IS NULL AND s.pid IS NOT NULL AND s.pid_started_at IS NOT NULL ORDER BY s.started_at DESC`,
  );
  const checked = await Promise.all(
    games.map(async (game) => {
      try {
        return (await isRunning(game)) ? [game] : [];
      } catch {
        return [{ ...game, unknown: true }];
      }
    }),
  );
  return checked.flat();
}

const STAGES: Record<string, string> = {
  Checking: "Getting ready",
  Waiting: "Waiting for another launch",
  Downloading: "Downloading game files",
  Launching: "Opening Minecraft",
};

export async function getStages() {
  const lines = (await oneclient("ps")).split("\n");
  const found = lines.map((line) => line.match(/^(\d+)\s.*\s{2,}(Checking|Waiting|Downloading|Launching)\b/));
  return new Map(found.flatMap((m) => (m ? [[Number(m[1]), STAGES[m[2]]] as const] : [])));
}

async function confirmStop({ name }: Game) {
  if (getPreferenceValues<Preferences>().skipConfirm) return true;
  const asked = Date.now();
  const confirmed = await confirmAlert({
    title: `Stop ${name}?`,
    message: "Unsaved progress may be lost.",
    primaryAction: { title: "Stop Instance", style: Alert.ActionStyle.Destructive },
    rememberUserChoice: true,
  });
  if (!confirmed && Date.now() - asked < 100) {
    await showToast({
      style: Toast.Style.Failure,
      title: `${name} was not stopped`,
      message: "You chose to always cancel. Reset Confirmation Dialogs in the settings to be asked again.",
      primaryAction: { title: "Open Settings", onAction: () => openExtensionPreferences() },
    });
  }
  return confirmed;
}

async function exits(game: Game) {
  for (let i = 0; i < 20; i++) {
    if (!(await isRunning(game))) return true;
    await setTimeout(250);
  }
  return false;
}

function signal({ pid }: Game, name: NodeJS.Signals) {
  try {
    process.kill(pid, name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}

async function stopWithoutCli(game: Game) {
  if (!(await isRunning(game))) return;
  signal(game, "SIGTERM");
  if (await exits(game)) return;
  signal(game, "SIGKILL");
  if (!(await exits(game))) throw new Error("It is still running");
}

export async function kill(game: Game) {
  if (!(await isRunning(game))) return;
  await cluster(game, "stop").catch((error) => {
    if (!isUnusable(error)) throw error;
    return stopWithoutCli(game);
  });
  if (!(await exits(game))) throw new Error("It is still running");
}

export async function stop(game: Game) {
  if (!(await confirmStop(game))) return;
  const toast = await showToast({ style: Toast.Style.Animated, title: `Stopping ${game.name}` });
  try {
    await kill(game);
    toast.style = Toast.Style.Success;
    toast.title = `Stopped ${game.name}`;
  } catch (error) {
    await showFailureToast(error, { title: `Could not stop ${game.name}` });
  }
}
