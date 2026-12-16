import { getPreferenceValues, open, showToast, Toast, confirmAlert, Alert } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Where Vitals keeps a link to its command, where Homebrew puts it, and the command inside the app
 * itself. The link appears once Let AI Assistants Ask Vitals is on; before that the app's own copy
 * answers with what to turn on, rather than the extension saying Vitals isn't installed.
 */
const KNOWN_PATHS = [
  join(homedir(), "Library/Application Support/Vitals/vitals"),
  "/opt/homebrew/bin/vitals",
  "/usr/local/bin/vitals",
  "/Applications/Vitals.app/Contents/Helpers/vitals",
  join(homedir(), "Applications/Vitals.app/Contents/Helpers/vitals"),
];

export const VITALS_SITE = "https://vitalsmac.com";
export const VITALS_DOWNLOAD = "https://vitalsmac.com/download";

/** Vitals isn't installed, or its command can't be found. */
export class VitalsMissingError extends Error {
  constructor() {
    super("Vitals isn't installed");
    this.name = "VitalsMissingError";
  }
}

/** The command ran and said why it couldn't answer: not running, no license, nothing matches. */
export class VitalsAnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VitalsAnswerError";
  }
}

export function vitalsPath(): string {
  const { vitalsPath } = getPreferenceValues<Preferences>();
  const chosen = vitalsPath?.trim().replace(/^~(?=\/)/, homedir());
  if (chosen) {
    if (existsSync(chosen)) return chosen;
    throw new VitalsMissingError();
  }
  const found = KNOWN_PATHS.find((path) => existsSync(path));
  if (!found) throw new VitalsMissingError();
  return found;
}

/** Runs `vitals` with the words given and returns what it printed. */
export function runVitals(args: string[], timeoutMs = 20_000): Promise<string> {
  const path = vitalsPath();
  return new Promise((resolve, reject) => {
    execFile(
      path,
      [...args, "--no-color"],
      { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const said = (stderr || stdout || "").trim().split("\n").filter(Boolean).pop();
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return reject(new VitalsMissingError());
          return reject(new VitalsAnswerError(said || error.message));
        }
        resolve(stdout);
      },
    );
  });
}

/** Asks `vitals <command> --json` and parses the answer. */
export async function vitals<T>(args: string[], timeoutMs?: number): Promise<T> {
  const text = await runVitals([...args, "--json"], timeoutMs);
  const value = JSON.parse(text) as T & { error?: string };
  if (value && typeof value === "object" && "error" in value && typeof value.error === "string") {
    throw new VitalsAnswerError(value.error);
  }
  return value;
}

/** Opens the Vitals window on an app, with its processes and history. */
export function showInVitals(app: string) {
  return open(`vitals://app?name=${encodeURIComponent(app)}`);
}

export function openVitals(tab?: string) {
  return open(tab ? `vitals://open?tab=${encodeURIComponent(tab)}` : "vitals://open");
}

type Verdict = "safe" | "ask_first" | "do_not";

interface CanQuit {
  verdict: Verdict;
  reason?: string;
  how?: string;
  target?: { kind: string; name: string };
  would_free?: { memory_mb?: number; ports?: number[] };
}

/**
 * Quits an app or stops a process the way Vitals does everywhere: its verdict first. Safe gets
 * Raycast's own confirmation; anything that needs a closer look is asked in Vitals' window, where
 * the person sees what would stop with it. Don't is refused with the reason.
 */
export async function quitThroughVitals(
  target: { app?: string; pid?: number; port?: number },
  label: string,
): Promise<boolean> {
  const words = target.app
    ? [target.app]
    : target.port
      ? ["--port", String(target.port)]
      : ["--pid", String(target.pid)];
  let check: CanQuit;
  try {
    check = await vitals<CanQuit>(["can-quit", ...words]);
  } catch (error) {
    await showFailure(error, `Couldn't check ${label}`);
    return false;
  }
  if (check.verdict === "do_not") {
    await showToast({
      style: Toast.Style.Failure,
      title: `Vitals won't quit ${label}`,
      message: [check.reason, check.how].filter(Boolean).join(" "),
    });
    return false;
  }
  const quitWords = target.app ? ["quit", target.app] : ["stop", ...words];
  if (check.verdict === "safe") {
    const freed = check.would_free?.memory_mb ? ` Frees ${formatMemory(check.would_free.memory_mb)}.` : "";
    const yes = await confirmAlert({
      title: `${target.app ? "Quit" : "Stop"} ${label}?`,
      message: `${check.reason ?? "Vitals says it is safe."}${freed}`,
      primaryAction: { title: target.app ? "Quit" : "Stop", style: Alert.ActionStyle.Destructive },
    });
    if (!yes) return false;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `${target.app ? "Quitting" : "Stopping"} ${label}…`,
    });
    try {
      await runVitals([...quitWords, "--yes"]);
      toast.style = Toast.Style.Success;
      toast.title = `${target.app ? "Quit" : "Stopped"} ${label}`;
      return true;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Couldn't ${target.app ? "quit" : "stop"} ${label}`;
      toast.message = error instanceof Error ? error.message : String(error);
      return false;
    }
  }
  // Ask first: Vitals shows the person what would stop, in its own window, and waits a minute.
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Vitals is asking about ${label}`,
    message: check.reason,
  });
  try {
    await runVitals([...quitWords, "--in-vitals"], 75_000);
    toast.style = Toast.Style.Success;
    toast.title = `${target.app ? "Quit" : "Stopped"} ${label}`;
    toast.message = undefined;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `${label} is still running`;
    toast.message = error instanceof Error ? error.message : String(error);
    return false;
  }
}

export async function showFailure(error: unknown, title: string) {
  if (error instanceof VitalsMissingError) {
    await showFailureToast(error, {
      title: "Vitals isn't installed",
      message: "Get it from vitalsmac.com",
      primaryAction: { title: "Download Free Trial", onAction: () => open(VITALS_DOWNLOAD) },
    });
    return;
  }
  await showFailureToast(error, { title });
}

// MARK: - Figures, as Vitals writes them

export function formatMemory(mb?: number): string {
  if (mb === undefined || mb === null) return "–";
  if (mb >= 1024) return `${(mb / 1024).toFixed(mb >= 10240 ? 1 : 2)} GB`;
  return `${Math.round(mb)} MB`;
}

export function formatPercent(value?: number, digits = 1): string {
  if (value === undefined || value === null) return "–";
  return `${value.toFixed(value >= 100 ? 0 : digits)}%`;
}

export function formatRate(mbPerSecond?: number): string {
  if (mbPerSecond === undefined || mbPerSecond === null) return "–";
  if (mbPerSecond >= 1) return `${mbPerSecond.toFixed(1)} MB/s`;
  const kb = mbPerSecond * 1024;
  return kb >= 1 ? `${Math.round(kb)} KB/s` : "0 KB/s";
}

export function formatWatts(watts?: number): string {
  if (watts === undefined || watts === null) return "–";
  return `${watts.toFixed(watts >= 10 ? 0 : 1)} W`;
}

export function formatHours(hours?: number): string {
  if (hours === undefined || hours === null) return "–";
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h >= 48) return `${Math.round(h / 24)}d`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** The last folder of a path: a project's name. */
export function folderName(path?: string): string {
  if (!path) return "";
  const parts = path.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export function tildePath(path?: string): string {
  if (!path) return "";
  return path.startsWith(homedir()) ? "~" + path.slice(homedir().length) : path;
}
