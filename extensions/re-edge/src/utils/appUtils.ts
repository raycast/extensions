import { existsSync } from "fs";
import os from "os";
import path from "path";
import { getPreferenceValues } from "@raycast/api";
import { ApplicationType } from "../types/enums";
import { Preferences } from "../types/interfaces";

export function getApplicationType(): ApplicationType {
  const { buildChoice } = getPreferenceValues<Preferences>();
  switch (buildChoice) {
    case "dev":
      return ApplicationType.EdgeDev;
    case "canary":
      return ApplicationType.EdgeCanary;
    case "beta":
      return ApplicationType.EdgeBeta;
    default:
      return ApplicationType.EdgeStable;
  }
}

export function getApplicationName(applicationType: ApplicationType = getApplicationType()): string {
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

export function isStableVersion(applicationType: ApplicationType = getApplicationType()): boolean {
  return applicationType === ApplicationType.EdgeStable;
}

export function getApplicationImage(applicationType: ApplicationType = getApplicationType()): string {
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

export function getEdgeChannelFolderName(applicationType: ApplicationType = getApplicationType()): string {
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

export function getAppExecutablePath(applicationType: ApplicationType = getApplicationType()): string {
  const folder = getEdgeChannelFolderName(applicationType);
  const candidates: string[] = [];

  const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");

  if (applicationType === ApplicationType.EdgeCanary) {
    candidates.push(path.join(localAppData, "Microsoft", folder, "Application", "msedge.exe"));
  } else {
    candidates.push(path.join(programFilesX86, "Microsoft", folder, "Application", "msedge.exe"));
    candidates.push(path.join(programFiles, "Microsoft", folder, "Application", "msedge.exe"));
    candidates.push(path.join(localAppData, "Microsoft", folder, "Application", "msedge.exe"));
  }

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}

export function isAppInstalled(applicationType: ApplicationType = getApplicationType()): boolean {
  return existsSync(getAppExecutablePath(applicationType));
}

export function getCurrentProfileCacheKey(): string {
  return `current-profile-${getApplicationType()}`;
}
