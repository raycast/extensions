import { open } from "@raycast/api";
import fs from "node:fs";
import path from "node:path";

/**
 * Extracts the 4-digit release year from an Adobe application folder name
 * (e.g. "Adobe Premiere Pro 2026" -> 2026, "Adobe Premiere Pro CC 2019" -> 2019).
 * Returns -1 when no year is present so unversioned/beta folders are deprioritized.
 */
export function extractAdobeVersionYear(folderName: string): number {
  const match = /\b(\d{4})\b/.exec(folderName);
  return match ? Number.parseInt(match[1], 10) : -1;
}

/**
 * Comparator that sorts Adobe application folders from newest release year to oldest.
 */
export function compareAdobeVersionFolders(a: string, b: string): number {
  const yearDiff = extractAdobeVersionYear(b) - extractAdobeVersionYear(a);
  if (yearDiff !== 0) {
    return yearDiff;
  }
  return b.localeCompare(a);
}

function findMediaEncoderAppPath(): string | null {
  if (process.platform !== "darwin") return null;
  const applicationsDir = "/Applications";
  try {
    if (!fs.existsSync(applicationsDir)) return null;
    const entries = fs.readdirSync(applicationsDir);
    const encoderFolders = entries
      .filter((entry) => entry.toLowerCase().startsWith("adobe media encoder") && !entry.endsWith(".zip"))
      .sort(compareAdobeVersionFolders);

    for (const folder of encoderFolders) {
      const fullFolder = path.join(applicationsDir, folder);
      if (folder.endsWith(".app")) {
        return fullFolder;
      }
      try {
        if (fs.statSync(fullFolder).isDirectory()) {
          const appBundle = fs.readdirSync(fullFolder).find((item) => item.endsWith(".app"));
          if (appBundle) {
            return path.join(fullFolder, appBundle);
          }
        }
      } catch {
        // Continue checking remaining folders
      }
    }
  } catch {
    // Graceful fallback
  }
  return null;
}

export function isMediaEncoderInstalled(): boolean {
  return findMediaEncoderAppPath() !== null;
}

export async function openInMediaEncoder(filePath: string): Promise<void> {
  if (process.platform !== "darwin") {
    throw new Error("Opening in Adobe Media Encoder is only supported on macOS");
  }
  const appPath = findMediaEncoderAppPath();
  if (!appPath) {
    throw new Error("Adobe Media Encoder is not installed in /Applications");
  }
  await open(filePath, appPath);
}
