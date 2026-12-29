import { ApplicationType } from "../types/enums";
import { getPreferenceValues } from "@raycast/api";
import { Preferences } from "../types/interfaces";
import { existsSync } from "fs";
import { homedir } from "os";
import path from "path";

export const isWindows = process.platform === "win32";

const { useDev } = getPreferenceValues<Preferences>();
const { buildChoice } = getPreferenceValues<Preferences>();

export function getApplicationType() {
  switch (buildChoice) {
    case "dev":
      return ApplicationType.EdgeDev;
    case "canary":
      return ApplicationType.EdgeCanary;
    case "beta":
      return ApplicationType.EdgeBeta;
    default:
      return useDev ? ApplicationType.EdgeDev : ApplicationType.EdgeStable;
  }
}

export function getApplicationName(applicationType: ApplicationType = getApplicationType()) {
  switch (applicationType) {
    case ApplicationType.EdgeDev:
      return "Microsoft Edge Dev";
    case ApplicationType.EdgeBeta:
      return "Microsoft Edge Beta";
    case ApplicationType.EdgeCanary:
      return "Microsoft Edge Canary";
    case ApplicationType.EdgeStable:
    default:
      return "Microsoft Edge";
  }
}

export function isStableVersion(applicationType: ApplicationType = getApplicationType()) {
  return applicationType === ApplicationType.EdgeStable;
}

export function getApplicationImage(applicationType: ApplicationType = getApplicationType()) {
  switch (applicationType) {
    case ApplicationType.EdgeDev:
      return "edge-dev.png";
    case ApplicationType.EdgeBeta:
      return "edge-beta.png";
    case ApplicationType.EdgeCanary:
      return "edge-canary.png";
    case ApplicationType.EdgeStable:
    default:
      return "edge-stable.png";
  }
}

export function getWindowsLocalAppDataPath() {
  return process.env.LOCALAPPDATA ?? path.join(homedir(), "AppData", "Local");
}

/**
 * @returns Folder below "Microsoft" that holds both the application and the user data of a build on Windows
 */
export function getWindowsFolderName(applicationType: ApplicationType = getApplicationType()) {
  switch (applicationType) {
    case ApplicationType.EdgeDev:
      return "Edge Dev";
    case ApplicationType.EdgeBeta:
      return "Edge Beta";
    case ApplicationType.EdgeCanary:
      return "Edge SxS";
    case ApplicationType.EdgeStable:
    default:
      return "Edge";
  }
}

export function getAppExecutablePath(applicationType: ApplicationType = getApplicationType()) {
  if (isWindows) {
    const candidates = [
      process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)",
      process.env.ProgramFiles ?? "C:\\Program Files",
      getWindowsLocalAppDataPath(),
    ].map((root) => path.join(root, "Microsoft", getWindowsFolderName(applicationType), "Application", "msedge.exe"));
    return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
  }

  const appName = getApplicationName(applicationType);
  return `/Applications/${appName}.app/Contents/MacOS/${appName}`;
}

// This depends on the buildChoice preference
export function getCurrentProfileCacheKey() {
  return `current-profile-${getApplicationType()}`;
}
