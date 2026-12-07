import {
  closeMainWindow,
  getApplications,
  open,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const MUSOU_DOWNLOAD_URL = "https://musouapp.com/?ref=raycast";
export const MUSOU_INSTALL_GUIDE_URL =
  "https://musouapp.com/install?ref=raycast";

export const NOT_INSTALLED_TITLE = "Musou for Mac Is Not Installed";
export const NOT_INSTALLED_BODY =
  "This extension requires the Musou Mac app to black out screens, isolate windows, and send local alerts. Download it from https://musouapp.com, move Musou.app to Applications, and open it once.";
export const NOT_INSTALLED_PRIMARY_ACTION = "Download Musou for Mac";
export const NOT_INSTALLED_SECONDARY_ACTION = "View Install Guide";

const DEFAULT_MUSOU_BUNDLE_ID = "local.oledsaver";
const MUSOU_BUNDLE_IDS = new Set([
  DEFAULT_MUSOU_BUNDLE_ID,
  "com.ilveri.oledsaver",
]);
const STATE_JSON_PATH = path.join(
  os.homedir(),
  "Library",
  "Logs",
  "Musou-state.json",
);

export type MusouURLAction =
  | "work-focus"
  | "pin"
  | "only-video"
  | "follow-mouse"
  | "away"
  | "blackout"
  | "dismiss"
  | "settings"
  | "panel";

export interface MusouInstallation {
  appPath: string;
  bundleId: string;
  oledctlPath: string | null;
}

export interface MusouLiveStatus {
  version: string;
  build: string;
  mode: string;
  overlayShown: boolean;
  videoOnly: boolean;
  agentMode: boolean;
  restBrowserBars: boolean;
  generatedAt: string;
}

function resolveOledctl(appPath: string): string | null {
  const candidate = path.join(appPath, "Contents", "MacOS", "oledctl");
  try {
    fs.accessSync(candidate, fs.constants.X_OK);
    return candidate;
  } catch {
    return null;
  }
}

async function resolveBundleId(
  appPath: string,
  knownBundleId?: string,
): Promise<string> {
  const trimmedKnown = knownBundleId?.trim();
  if (trimmedKnown) {
    return trimmedKnown;
  }

  const infoPlistPath = path.join(appPath, "Contents", "Info.plist");
  try {
    const { stdout } = await execFileAsync(
      "/usr/bin/defaults",
      ["read", infoPlistPath, "CFBundleIdentifier"],
      {
        timeout: 1500,
      },
    );
    const parsed = stdout.trim();
    if (parsed) {
      return parsed;
    }
  } catch {
    // Fall back to the default Musou bundle identifier if Info.plist cannot be read.
  }

  return DEFAULT_MUSOU_BUNDLE_ID;
}

export async function findMusouInstallation(): Promise<MusouInstallation | null> {
  const directCandidates = [
    "/Applications/Musou.app",
    path.join(os.homedir(), "Applications", "Musou.app"),
  ];
  for (const appPath of directCandidates) {
    if (fs.existsSync(appPath)) {
      const bundleId = await resolveBundleId(appPath);
      return { appPath, bundleId, oledctlPath: resolveOledctl(appPath) };
    }
  }

  try {
    const apps = await getApplications();
    const match = apps.find(
      (app) =>
        (app.bundleId !== undefined && MUSOU_BUNDLE_IDS.has(app.bundleId)) ||
        path.basename(app.path).toLowerCase() === "musou.app",
    );
    if (match && fs.existsSync(match.path)) {
      const bundleId = await resolveBundleId(match.path, match.bundleId);
      return {
        appPath: match.path,
        bundleId,
        oledctlPath: resolveOledctl(match.path),
      };
    }
  } catch {
    // Fall through to null when Raycast application lookup is unavailable.
  }

  return null;
}

export async function showMusouNotInstalledToast(): Promise<void> {
  await showToast({
    style: Toast.Style.Failure,
    title: NOT_INSTALLED_TITLE,
    message:
      "Download the Musou Mac app from https://musouapp.com to use this command.",
    primaryAction: {
      title: NOT_INSTALLED_PRIMARY_ACTION,
      onAction: () => {
        void open(MUSOU_DOWNLOAD_URL);
      },
    },
    secondaryAction: {
      title: NOT_INSTALLED_SECONDARY_ACTION,
      onAction: () => {
        void open(MUSOU_INSTALL_GUIDE_URL);
      },
    },
  });
}

export async function isURLAutomationEnabled(
  bundleId = DEFAULT_MUSOU_BUNDLE_ID,
): Promise<boolean> {
  const domain = bundleId.trim() || DEFAULT_MUSOU_BUNDLE_ID;
  try {
    const { stdout } = await execFileAsync(
      "/usr/bin/defaults",
      ["read", domain, "allowURLAutomation"],
      {
        timeout: 1500,
      },
    );
    const normalized = stdout.trim().toLowerCase();
    return normalized === "1" || normalized === "true";
  } catch {
    return false;
  }
}

export async function triggerMusouURL(
  action: MusouURLAction,
  options: {
    hudTitle: string;
    requiresOptIn?: boolean;
    foreground?: boolean;
    closeRaycast?: boolean;
  },
): Promise<boolean> {
  try {
    const install = await findMusouInstallation();
    if (!install) {
      await showMusouNotInstalledToast();
      return false;
    }

    const requiresOptIn = options.requiresOptIn ?? true;
    const targetURL = `musou://${action}`;

    if (requiresOptIn) {
      const allowed = await isURLAutomationEnabled(install.bundleId);
      if (!allowed) {
        await open(targetURL);
        await showToast({
          style: Toast.Style.Animated,
          title: "Enable URL Automation in Musou",
          message:
            "Turn on Allow URL automation in Musou Settings > More > Automation, then retry.",
          primaryAction: {
            title: "Open Musou Settings",
            onAction: () => {
              void open("musou://settings");
            },
          },
        });
        return false;
      }
    }

    if (options.closeRaycast ?? true) {
      await closeMainWindow();
    }

    if (options.foreground) {
      await open(targetURL);
    } else {
      // Use `open -g` so background actions like Toggle Pin Active Window never steal frontmost focus.
      await execFileAsync("/usr/bin/open", ["-g", targetURL], {
        timeout: 3000,
      });
    }

    await showHUD(options.hudTitle);
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Failed to run Musou action" });
    return false;
  }
}

export async function sendMusouAgentAlert(
  rawMessage: string,
): Promise<boolean> {
  try {
    const install = await findMusouInstallation();
    if (!install) {
      await showMusouNotInstalledToast();
      return false;
    }

    const message = rawMessage.trim();
    if (!message) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Message Required",
        message: "Enter a short alert message to send to Musou.",
      });
      return false;
    }

    if (!install.oledctlPath) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Musou CLI Helper Not Found",
        message:
          "Reinstall Musou from musouapp.com so Contents/MacOS/oledctl is available.",
        primaryAction: {
          title: NOT_INSTALLED_PRIMARY_ACTION,
          onAction: () => {
            void open(MUSOU_DOWNLOAD_URL);
          },
        },
      });
      return false;
    }

    // Always pass arguments directly to execFile (never a shell) to prevent command injection.
    await execFileAsync(install.oledctlPath, ["news", message], {
      timeout: 3000,
    });
    await showHUD(`Sent Musou alert: ${message}`);
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Failed to send Musou alert" });
    return false;
  }
}

function parseStateSnapshot(raw: string): MusouLiveStatus | null {
  try {
    const data = JSON.parse(raw) as {
      version?: unknown;
      build?: unknown;
      generatedAt?: unknown;
      config?: {
        mode?: unknown;
        videoOnly?: unknown;
        agentMode?: unknown;
        restBrowserBars?: unknown;
      };
      geometry?: {
        overlayShown?: unknown;
      };
    };
    if (
      typeof data.version !== "string" ||
      typeof data.config?.mode !== "string"
    ) {
      return null;
    }
    return {
      version: data.version,
      build: typeof data.build === "string" ? data.build : "",
      mode: data.config.mode,
      overlayShown: data.geometry?.overlayShown === true,
      videoOnly: data.config.videoOnly === true,
      agentMode: data.config.agentMode === true,
      restBrowserBars: data.config.restBrowserBars === true,
      generatedAt: typeof data.generatedAt === "string" ? data.generatedAt : "",
    };
  } catch {
    return null;
  }
}

export async function readMusouLiveStatus(
  install: MusouInstallation,
): Promise<MusouLiveStatus | null> {
  if (!install.oledctlPath) {
    return null;
  }

  let prevMtime = -1;
  try {
    if (fs.existsSync(STATE_JSON_PATH)) {
      prevMtime = fs.statSync(STATE_JSON_PATH).mtimeMs;
    }
  } catch {
    prevMtime = -1;
  }

  try {
    await execFileAsync(install.oledctlPath, ["status", "inspect"], {
      timeout: 1500,
    });
  } catch {
    return null;
  }

  const deadline = Date.now() + 450;
  while (Date.now() < deadline) {
    try {
      if (fs.existsSync(STATE_JSON_PATH)) {
        const stat = fs.statSync(STATE_JSON_PATH);
        if (stat.mtimeMs !== prevMtime || prevMtime === -1) {
          const parsed = parseStateSnapshot(
            fs.readFileSync(STATE_JSON_PATH, "utf-8"),
          );
          if (parsed) {
            return parsed;
          }
        }
      }
    } catch {
      // Ignore transient file-read races while Musou writes the snapshot.
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
  }

  try {
    if (fs.existsSync(STATE_JSON_PATH)) {
      return parseStateSnapshot(fs.readFileSync(STATE_JSON_PATH, "utf-8"));
    }
  } catch {
    return null;
  }
  return null;
}
