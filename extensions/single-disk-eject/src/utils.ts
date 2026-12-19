import fs from "fs";
import util from "util";
import child_process from "child_process";
import os from "os";
import path from "path";
import { showToast, Toast, getPreferenceValues, environment } from "@raycast/api";

import { excludeIgnoredVolumes, parseIgnoredVolumes } from "./ignored-volumes";
import { Volume, Preferences } from "./types";

const exec = util.promisify(child_process.exec);
const execFile = util.promisify(child_process.execFile);

/**
 * List all currently-mounted volumes, showing a failure toast and returning
 * an empty list when listing fails
 */
export async function listVolumes(): Promise<Volume[]> {
  try {
    return await readVolumes();
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e));
    console.log(error.message);
    showToast({ style: Toast.Style.Failure, title: "Error listing volumes", message: error.message });
    return [];
  }
}

/**
 * List all currently-mounted volumes. Throws when listing fails, so callers
 * that cannot show a toast (the widget) can handle the error themselves.
 */
export async function readVolumes(): Promise<Volume[]> {
  switch (os.platform()) {
    case "darwin":
      return listVolumesMac();

    case "win32":
      return listVolumesWindows();

    default:
      throw new Error("Unsupported environment");
  }
}

async function listVolumesMac(): Promise<Volume[]> {
  const exePath = "ls /Volumes";
  const options = {
    timeout: 0,
  };

  const { stdout } = await exec(exePath, options);
  return getVolumesFromLsCommandMac(stdout);
}

function getVolumesFromLsCommandMac(raw: string): Volume[] {
  const replacementChars = "~~~~~~~~~";
  const updatedRaw = raw.replace(/\n/g, replacementChars);
  const prefs = getPreferenceValues<Preferences>();

  const parts = updatedRaw.split(replacementChars);
  const volumes: Volume[] = parts
    .map((p) => ({
      name: p,
    }))
    .filter((v) => v.name !== "")
    .filter((v) => !v.name.includes("TimeMachine.localsnapshots"));

  return excludeIgnoredVolumes(volumes, prefs?.ignoredVolumes);
}

async function listVolumesWindows(): Promise<Volume[]> {
  // Use PowerShell to list removable drives (DriveType=2)
  const { stdout } = await exec(
    "powershell -NoProfile -NonInteractive -Command \"Get-CimInstance -ClassName Win32_LogicalDisk -Filter 'DriveType=2' | Select-Object DeviceID, VolumeName | ConvertTo-Csv -NoTypeInformation\"",
    {
      timeout: 10000,
      windowsHide: true, // Prevents console handle from interfering with event loop
    },
  );

  return getVolumesFromPowerShellWindows(stdout);
}

function getVolumesFromPowerShellWindows(raw: string): Volume[] {
  const prefs = getPreferenceValues<Preferences>();
  const volumesToIgnore = parseIgnoredVolumes(prefs?.ignoredVolumes);

  try {
    // Parse CSV output from PowerShell
    // Format is: "DeviceID","VolumeName"
    const lines = raw
      .trim()
      .split(/\r?\n/)
      .slice(1) // Skip header line
      .filter((line) => line.trim() !== "");

    let volumes: Volume[] = lines
      .map((line) => {
        const cleanLine = line.replace(/"/g, "");
        const parts = cleanLine.split(",");
        if (parts.length < 2) return null;

        const driveLetter = parts[0]?.trim(); // DeviceID (e.g., "E:")
        const rawLabel = parts[1]?.trim() || ""; // VolumeName

        if (!driveLetter) return null;

        // Handle empty labels (some USBs have no name)
        const label = rawLabel && rawLabel.length > 0 ? rawLabel : "Removable Drive";

        // Format as "E: (Backup Stick)" or "E: (Removable Drive)"
        const name = `${driveLetter} (${label})`;
        return { name };
      })
      .filter((v): v is Volume => v !== null);

    // Apply ignored volumes filter
    if (volumesToIgnore.length > 0) {
      volumes = volumes.filter((v) => !volumesToIgnore.some((ignored) => v.name.includes(ignored)));
    }

    return volumes;
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e));
    console.log("Error parsing PowerShell output:", error.message);
    return [];
  }
}

/**
 * Given the name of a mounted volume, safely ejects that volume
 * Very much based on the node-eject-media package, updated for
 * more modern JS
 * https://github.com/jayalfredprufrock/node-eject-media/blob/master/index.js
 *
 * timeoutMs: macOS only; 0 = no limit
 */
export async function ejectVolume(volume: Volume, timeoutMs = 0): Promise<void> {
  switch (os.platform()) {
    case "darwin":
      await ejectVolumeMac(volume, timeoutMs);
      break;

    case "win32":
      await ejectVolumeWindows(volume);
      break;

    default:
      throw new Error("Unsupported environment");
  }
}

/**
 * timeoutMs: 0 = no limit
 */
async function ejectVolumeMac(volume: Volume, timeoutMs: number): Promise<void> {
  const options = { timeout: timeoutMs };

  // NOTE: This could potentially let an error go through, however the calling function
  // should handle it, and show toasts appropriately
  // Pass the mount point: diskutil resolves a bare name to the first volume with
  // that name, which can be a different volume (e.g. another "Recovery")
  await execFile("/usr/sbin/diskutil", ["eject", volumePath(volume)], options);
}

/**
 * Path of a listed volume: its mount point on macOS, the drive root on Windows
 */
export function volumePath(volume: Volume): string {
  return os.platform() === "win32" ? `${volume.name.split(":")[0]}:\\` : path.join("/Volumes", volume.name);
}

/**
 * Widget order on macOS: browsable volumes first, then `nobrowse` mounts, then
 * aliases such as Macintosh HD. Keeps the listed order inside each group, and
 * the listed order when the mounts cannot be read.
 */
export async function orderVolumesForWidget(volumes: Volume[]): Promise<Volume[]> {
  if (os.platform() !== "darwin") return volumes;
  try {
    const [{ stdout }, entries] = await Promise.all([
      execFile("/sbin/mount", [], { timeout: 2000 }),
      // Dirent types come from /Volumes itself, so no mounted volume is touched
      fs.promises.readdir("/Volumes", { withFileTypes: true }),
    ]);
    const aliases = new Set(entries.filter((entry) => entry.isSymbolicLink()).map((entry) => entry.name));
    return rankVolumes(volumes, stdout, aliases);
  } catch {
    return volumes;
  }
}

function rankVolumes(volumes: Volume[], mountOutput: string, aliases: Set<string>): Volume[] {
  const hidden = new Set<string>();
  for (const line of mountOutput.split("\n")) {
    const match = line.match(/ on (\/.*) \(([^)]*)\)$/);
    if (match && match[2].split(", ").includes("nobrowse")) hidden.add(match[1]);
  }
  const rank = (volume: Volume) => (aliases.has(volume.name) ? 2 : hidden.has(volumePath(volume)) ? 1 : 0);
  return [...volumes].sort((a, b) => rank(a) - rank(b));
}

async function ejectVolumeWindows(volume: Volume): Promise<void> {
  // Extract drive letter from the "E: (Label)" format
  const driveLetter = volume.name.split(":")[0];

  // Path to PowerShell script in the assets folder using Raycast environment
  const scriptPath = path.join(environment.assetsPath, "eject.ps1");

  // Use execFile for security - prevents command injection by passing arguments as array
  // This is safer than exec() which uses shell string interpolation
  await execFile(
    "powershell",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath, "-DriveLetter", driveLetter],
    { timeout: 10000, windowsHide: true }, // Prevents console handle from interfering with event loop
  );
}
