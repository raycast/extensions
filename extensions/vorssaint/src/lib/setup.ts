import { execFile } from "child_process";
import { existsSync } from "fs";
import { promisify } from "util";
import {
  ACCESSIBILITY_SETTINGS_URL,
  APP_BUNDLE_ID,
  APP_NAME,
  APP_PATHS,
  DOWNLOAD_URL,
  OPEN_BIN,
  PGREP_BIN,
} from "./constants";

const execFileAsync = promisify(execFile);

export type SetupIssue = "not-installed" | "not-running" | "accessibility";

export interface IssueGuidance {
  title: string;
  description: string;
  actionTitle: string;
  /** A URL to open, or "app" to open Vorssaint itself. */
  actionTarget: string;
}

const GUIDANCE: Record<SetupIssue, IssueGuidance> = {
  "not-installed": {
    title: "Vorssaint Is Not Installed",
    description: "Download Vorssaint to use its tools from Raycast.",
    actionTitle: "Download Vorssaint",
    actionTarget: DOWNLOAD_URL,
  },
  "not-running": {
    title: "Vorssaint Is Not Running",
    description: "Open Vorssaint, then run the command again.",
    actionTitle: "Open Vorssaint",
    actionTarget: "app",
  },
  accessibility: {
    title: "Raycast Cannot Press Shortcuts",
    description:
      "Allow Raycast under Privacy & Security → Accessibility so it can press Vorssaint's shortcuts.",
    actionTitle: "Open Accessibility Settings",
    actionTarget: ACCESSIBILITY_SETTINGS_URL,
  },
};

export function describeIssue(issue: SetupIssue): IssueGuidance {
  return GUIDANCE[issue];
}

/** Something the user can fix stands between Raycast and Vorssaint. */
export class SetupError extends Error {
  readonly issue: SetupIssue;
  readonly guidance: IssueGuidance;

  constructor(issue: SetupIssue) {
    const guidance = describeIssue(issue);
    super(guidance.description);
    this.name = "SetupError";
    this.issue = issue;
    this.guidance = guidance;
  }
}

/** Path of the installed app, looking in both the system and the user Applications folder. */
export function findApp(
  paths: readonly string[] = APP_PATHS,
): string | undefined {
  return paths.find((path) => existsSync(path));
}

/** The installed app's path, or a SetupError that offers the download. */
export function requireApp(paths: readonly string[] = APP_PATHS): string {
  const appPath = findApp(paths);
  if (!appPath) throw new SetupError("not-installed");
  return appPath;
}

/** Whether a Vorssaint process exists. `pgrep` exits 1 when nothing matches. */
export async function isRunning(
  processName: string = APP_NAME,
  pgrepBin: string = PGREP_BIN,
): Promise<boolean> {
  try {
    await execFileAsync(pgrepBin, ["-x", processName], { timeout: 3000 });
    return true;
  } catch (error) {
    if ((error as { code?: unknown }).code === 1) return false;
    throw error;
  }
}

/**
 * Opens Vorssaint. When the app is already running macOS sends it a reopen
 * event, which makes it show its menu bar panel.
 */
export async function openVorssaint(): Promise<void> {
  requireApp();
  await execFileAsync(OPEN_BIN, ["-b", APP_BUNDLE_ID], { timeout: 5000 });
}
