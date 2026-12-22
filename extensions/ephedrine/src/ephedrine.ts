import { Clipboard, getApplications, open, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  APP_BUNDLE_ID,
  formatMinutes,
  isStay,
  links,
  MIN_VERSION,
  parseStatus,
  plistVersion,
  Status,
  outcome,
  versionAtLeast,
} from "./lib";

const STATUS_PATH = join(homedir(), ".claude", "ephedrine", "status.json");
const INSTALL = "brew install 3xyy/tap/ephedrine && ephedrine setup";
const UPGRADE = "brew upgrade 3xyy/tap/ephedrine && ephedrine setup";
export const HOMEPAGE = "https://github.com/3xyy/ephedrine";

export type Problem = { title: string; message: string; command: string; copyTitle: string };

/** What's in the way when Ephedrine isn't installed, or is too old to take links. Null when it's fine. */
export async function findProblem(): Promise<Problem | null> {
  const app = (await getApplications()).find((a) => a.bundleId === APP_BUNDLE_ID);
  if (!app) {
    return {
      title: "Ephedrine isn't installed",
      message: "It's a free menu bar app. Install it with Homebrew.",
      command: INSTALL,
      copyTitle: "Copy Install Command",
    };
  }
  const version = await readFile(join(app.path, "Contents", "Info.plist"), "utf8")
    .then(plistVersion)
    .catch(() => null);
  if (version && !versionAtLeast(version, MIN_VERSION)) {
    return {
      title: "Update Ephedrine",
      message: `This needs Ephedrine ${MIN_VERSION} or later (you have ${version}).`,
      command: UPGRADE,
      copyTitle: "Copy Update Command",
    };
  }
  return null;
}

/** False, with a toast that says how to fix it, if Ephedrine is missing or too old. */
export async function ensureEphedrine(): Promise<boolean> {
  const problem = await findProblem();
  if (!problem) return true;
  await showToast({
    style: Toast.Style.Failure,
    title: problem.title,
    message: problem.message,
    primaryAction: { title: problem.copyTitle, onAction: () => Clipboard.copy(problem.command) },
    secondaryAction: { title: "Open Ephedrine on GitHub", onAction: () => open(HOMEPAGE) },
  });
  return false;
}

/**
 * Opens an ephedrine:// link, launching Ephedrine if needed.
 * In the background, so nothing takes the focus and a Raycast view stays open.
 * `asRaycast` opens it as Raycast itself: for Settings, which should come to
 * the front, and for turning the main switch off, which Ephedrine otherwise
 * announces in case it was a web page's doing. False (and a toast) if it didn't work.
 */
export async function send(link: string, asRaycast = false): Promise<boolean> {
  try {
    if (!(await ensureEphedrine())) return false;
    if (asRaycast) await open(link);
    else await promisify(execFile)("/usr/bin/open", ["-g", link]);
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't reach Ephedrine" });
    return false;
  }
  return true;
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"; // it exists, it just isn't ours to signal
  }
}

/**
 * What Ephedrine says once `ready` is true of it, or its last word when that
 * doesn't come: it answers a link in well under a second, unless it has to start.
 */
export async function statusWhen(ready: (s: Status) => boolean, wasRunning: boolean): Promise<Status | null> {
  const tries = wasRunning ? 12 : 40; // 150 ms each
  for (let i = 0; ; i++) {
    const status = await readStatus();
    if ((status && ready(status)) || i >= tries) return status;
    await new Promise((done) => setTimeout(done, 150));
  }
}

/**
 * Opens a link, waits for Ephedrine to have done it, and says so. If it didn't,
 * a toast says why, which leaves an open view as it was. True only if it worked.
 */
export async function ask(
  link: string,
  worked: (s: Status) => boolean,
  done: (s: Status) => string,
  failed: string,
  asRaycast = false,
): Promise<boolean> {
  const wasRunning = (await readStatus()) !== null;
  if (!(await send(link, asRaycast))) return false;
  const { ok, text } = outcome(await statusWhen(worked, wasRunning), worked, done);
  if (ok) await showHUD(text);
  else await showToast({ style: Toast.Style.Failure, title: failed, message: text });
  return ok;
}

export async function startStayAwake(minutes: number): Promise<boolean> {
  const askedAt = new Date();
  return ask(
    links.stayAwake(minutes),
    (s) => s.keepingAwake && isStay(s.stayAwake, minutes, askedAt),
    () => (minutes > 0 ? `Staying awake for ${formatMinutes(minutes)}` : "Staying awake until you turn it off"),
    "Stay Awake didn't start",
  );
}

export async function setKeepAwake(on: boolean): Promise<boolean> {
  return ask(
    links.keepAwake(on ? "on" : "off"),
    (s) => s.enabled === on,
    () => (on ? "Keeping the Mac awake while agents work" : "Keep awake for agents is off"),
    on ? "Keep awake for agents didn't turn on" : "Keep awake for agents didn't turn off",
    !on,
  );
}

/** What Ephedrine says it's doing, or null when it isn't running. */
export async function readStatus(): Promise<Status | null> {
  const text = await readFile(STATUS_PATH, "utf8").catch(() => null);
  return parseStatus(text, pidAlive);
}
