import { environment, getPreferenceValues, LocalStorage } from "@raycast/api";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import {
  getDiagnostics,
  getHiderInfo,
  requestAccessibilityAccess,
  restartHider,
  startHider,
  stopHider,
} from "swift:../../swift/ProtectionIconHider";

/** What the background hider last reported. */
export type HiderStatus = "needsAccess" | "waiting" | "hiding" | "island";

export interface HiderInfo {
  /** Whether the background hider is running. */
  running: boolean;
  pid?: number;
  status?: HiderStatus;
  /** Milliseconds since 1970 when the hider last reported. */
  updatedAt?: number;
  startedAt?: number;
  /** Whether Raycast has Accessibility access, which the hider needs to find the icon. */
  trusted: boolean;
  macOSVersion: string;
  /** macOS 27.3 and later show the System & App Protection Override icon. */
  showsProtectionIcon: boolean;
}

/** System Settings ▸ Privacy & Security ▸ System & App Protection Override (formerly Accessibility). */
export const PROTECTION_SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

const ENABLED_KEY = "hidingEnabled";
/** The hider rewrites its status every 2 seconds. */
const HEARTBEAT_MAX_AGE = 10_000;

const hiderDirectory = () => join(environment.supportPath, "hider");

/** Hands the extension's preferences to the hider, which reads them every 2 seconds. */
export async function writeHiderConfig(): Promise<void> {
  const { closeGap } = getPreferenceValues<Preferences>();
  await mkdir(hiderDirectory(), { recursive: true });
  await writeFile(join(hiderDirectory(), "config.json"), JSON.stringify({ closeGap: closeGap !== false }));
}

export async function isHidingEnabled(): Promise<boolean> {
  return (await LocalStorage.getItem<boolean>(ENABLED_KEY)) === true;
}

/**
 * Saves the user's choice for the background command, and for the hider itself: while the `stopped` file exists, no
 * hider runs, even one a background refresh started at the same moment as Show Protection Icon.
 */
async function setHidingEnabled(enabled: boolean): Promise<void> {
  const stopped = join(hiderDirectory(), "stopped");
  if (enabled) {
    await rm(stopped, { force: true });
    await LocalStorage.setItem(ENABLED_KEY, true);
  } else {
    await LocalStorage.removeItem(ENABLED_KEY);
    await mkdir(hiderDirectory(), { recursive: true });
    await writeFile(stopped, "");
  }
}

export async function readHiderInfo(): Promise<HiderInfo> {
  return (await getHiderInfo(environment.supportPath)) as HiderInfo;
}

/** Starts hiding the icon and remembers it, so the background command keeps the hider running. */
export async function startHiding(): Promise<HiderInfo> {
  await setHidingEnabled(true);
  await writeHiderConfig();
  const info = (await startHider(environment.supportPath)) as HiderInfo;
  // macOS asks the user once; after that this only reports whether access is granted.
  if (!info.trusted) await requestAccessibilityAccess();
  return info;
}

/** Stops hiding the icon, until the user hides it again. */
export async function stopHiding(): Promise<HiderInfo> {
  await setHidingEnabled(false);
  return (await stopHider(environment.supportPath)) as HiderInfo;
}

export async function restartHiding(): Promise<HiderInfo> {
  await setHidingEnabled(true);
  await writeHiderConfig();
  return (await restartHider(environment.supportPath)) as HiderInfo;
}

export async function askForAccessibilityAccess(): Promise<boolean> {
  return Boolean(await requestAccessibilityAccess());
}

export async function readDiagnostics(): Promise<string> {
  const info = await readHiderInfo();
  const details = String(await getDiagnostics());
  return [
    `Protection Icon Hider, Raycast ${environment.raycastVersion}`,
    `Hider: ${info.running ? `running (${info.status ?? "starting"})` : "stopped"}`,
    details,
  ].join("\n");
}

/** Whether the hider reported recently, read from its status file without starting any process. */
async function hasFreshHeartbeat(): Promise<boolean> {
  try {
    const text = await readFile(join(hiderDirectory(), "status.json"), "utf8");
    const { updatedAt } = JSON.parse(text) as { updatedAt?: number };
    return typeof updatedAt === "number" && Date.now() - updatedAt < HEARTBEAT_MAX_AGE;
  } catch {
    return false;
  }
}

/**
 * Run by the background command every minute: starts the hider again after a restart of the Mac or of Raycast,
 * an update of the extension, or a crash. Does nothing unless the user chose to hide the icon.
 */
export async function keepHiding(): Promise<void> {
  if (!(await isHidingEnabled())) return;
  // Picks up a change to the preferences within a minute.
  await writeHiderConfig();
  if (await hasFreshHeartbeat()) return;
  await startHider(environment.supportPath);
}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface HideOutcome {
  message: string;
  /** The user has something to do in System & App Protection Override. */
  needsSettings: boolean;
}

/** What to tell the user after starting the hider, from what it reported after its first look at the menu bar. */
export function describeHideOutcome(info: HiderInfo): HideOutcome {
  if (!info.running) throw new Error("The hider isn't running. Try Restart Hider in Protection Icon Status.");
  if (!info.trusted || info.status === "needsAccess") {
    return { message: "Turn on Raycast in System & App Protection Override to hide the icon", needsSettings: true };
  }
  switch (info.status) {
    case "hiding":
      return { message: "Protection icon hidden", needsSettings: false };
    case "island":
      return {
        message: "The icon is around the camera: turn off Live Activity for each app to move it to the menu bar",
        needsSettings: true,
      };
    case "waiting":
      return {
        message: info.showsProtectionIcon
          ? "The protection icon will be hidden as soon as it appears"
          : `Ready: macOS ${info.macOSVersion} doesn't show the protection icon yet`,
        needsSettings: false,
      };
    default:
      return { message: "Starting to hide the protection icon…", needsSettings: false };
  }
}
