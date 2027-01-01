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

export type MusouDisplayToggleAction =
  | "toggle-display-1"
  | "toggle-display-2"
  | "toggle-display-3"
  | "toggle-display-4";

export type MusouURLAction =
  | "work-focus"
  | "pin"
  | "only-video"
  | "follow-mouse"
  | "away"
  | "custom"
  | "blackout"
  | "dismiss"
  | "pause-15m"
  | "pause-1h"
  | "pause-tomorrow"
  | "resume"
  | "shade-black"
  | "shade-dim-75"
  | "shade-dim-50"
  | "effect-instant"
  | "effect-fade"
  | "effect-dissolve"
  | "effect-snap"
  | "effect-fluid"
  | "effect-aperture"
  | "effect-burn"
  | "effect-eclipse"
  | "effect-blackhole"
  | "toggle-video-only"
  | "toggle-rest-bars"
  | "stream-video"
  | "stream-video-chat"
  | "stream-whole"
  | MusouDisplayToggleAction
  | "settings"
  | "panel";

export interface MusouInstallation {
  appPath: string;
  bundleId: string;
  oledctlPath: string | null;
}

export interface MusouMonitorStatus {
  id: string;
  name: string;
  width: number;
  height: number;
  refreshHz: number;
  main: boolean;
  enabled: boolean;
}

export interface MusouLiveStatus {
  version: string;
  build: string;
  mode: string;
  enabled: boolean;
  overlayShown: boolean;
  videoOnly: boolean;
  agentMode: boolean;
  restBrowserBars: boolean;
  shade: number;
  wakeEffect: string;
  premiumUnlocked: boolean;
  restedTodaySeconds: number | null;
  restedTotalSeconds: number | null;
  monitors: MusouMonitorStatus[];
  generatedAt: string;
}

export function formatRestedDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return `${safe}s`;
}

export function displayToggleActionForIndex(
  index: number,
): MusouDisplayToggleAction | null {
  switch (index) {
    case 0:
      return "toggle-display-1";
    case 1:
      return "toggle-display-2";
    case 2:
      return "toggle-display-3";
    case 3:
      return "toggle-display-4";
    default:
      return null;
  }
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

    const shouldClose = options.closeRaycast ?? true;
    if (shouldClose) {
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

    if (shouldClose) {
      await showHUD(options.hudTitle);
    } else {
      await showToast({
        style: Toast.Style.Success,
        title: options.hudTitle,
      });
    }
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

function parseMonitors(raw: unknown): MusouMonitorStatus[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: MusouMonitorStatus[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const row = item as Record<string, unknown>;
    if (typeof row.name !== "string" || !row.name.trim()) {
      continue;
    }
    out.push({
      id: typeof row.id === "string" ? row.id : row.name,
      name: row.name,
      width: typeof row.width === "number" ? Math.round(row.width) : 0,
      height: typeof row.height === "number" ? Math.round(row.height) : 0,
      refreshHz:
        typeof row.refreshHz === "number" ? Math.round(row.refreshHz) : 60,
      main: row.main === true,
      enabled: row.enabled !== false,
    });
  }
  return out;
}

function parseStateSnapshot(raw: string): MusouLiveStatus | null {
  try {
    const data = JSON.parse(raw) as {
      version?: unknown;
      build?: unknown;
      generatedAt?: unknown;
      restedTodaySeconds?: unknown;
      restedTotalSeconds?: unknown;
      monitors?: unknown;
      config?: {
        mode?: unknown;
        enabled?: unknown;
        videoOnly?: unknown;
        agentMode?: unknown;
        restBrowserBars?: unknown;
        shade?: unknown;
        wakeEffect?: unknown;
        premiumUnlocked?: unknown;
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
      enabled: data.config.enabled !== false,
      overlayShown: data.geometry?.overlayShown === true,
      videoOnly: data.config.videoOnly === true,
      agentMode: data.config.agentMode === true,
      restBrowserBars: data.config.restBrowserBars === true,
      shade: typeof data.config.shade === "number" ? data.config.shade : 1,
      wakeEffect:
        typeof data.config.wakeEffect === "string"
          ? data.config.wakeEffect.toLowerCase()
          : "",
      premiumUnlocked: data.config.premiumUnlocked === true,
      restedTodaySeconds:
        typeof data.restedTodaySeconds === "number"
          ? data.restedTodaySeconds
          : null,
      restedTotalSeconds:
        typeof data.restedTotalSeconds === "number"
          ? data.restedTotalSeconds
          : null,
      monitors: parseMonitors(data.monitors),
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

  // Fast path (Musou 1.4.1+): `oledctl status --json` streams live JSON directly over stdout (<15ms).
  try {
    const { stdout } = await execFileAsync(
      install.oledctlPath,
      ["status", "--json"],
      {
        timeout: 1200,
      },
    );
    const parsed = parseStateSnapshot(stdout);
    if (parsed) {
      return parsed;
    }
  } catch {
    // Gracefully fall back to Musou < 1.4.1 `status inspect` + state file when `--json` is unavailable.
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
