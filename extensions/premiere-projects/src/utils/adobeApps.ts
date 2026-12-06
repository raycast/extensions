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

/**
 * Reads Adobe Premiere Pro Prefs XML files across installed versions and profiles,
 * merging MRU entries by preferences file modification time and MRU index descending.
 */
export async function readPremierePrefsRecentsFromDir(
  premiereDocsDir: string,
  normalizePath: (p: string) => string = (p) => p,
): Promise<string[]> {
  if (!fs.existsSync(premiereDocsDir)) return [];

  const bestScoreByPath = new Map<string, { path: string; score: number }>();
  let readError: unknown = null;

  try {
    const versionDirs = await fs.promises.readdir(premiereDocsDir);
    for (const vDir of versionDirs) {
      const fullVDir = path.join(premiereDocsDir, vDir);
      const vStat = await fs.promises.stat(fullVDir).catch(() => null);
      if (!vStat || !vStat.isDirectory()) continue;

      const subEntries = await fs.promises.readdir(fullVDir).catch((err) => {
        readError = err;
        return [] as string[];
      });
      const profileDirs = subEntries.filter((s) => s.startsWith("Profile-"));
      const candidateDirs = profileDirs.length > 0 ? profileDirs.map((p) => path.join(fullVDir, p)) : [fullVDir];

      for (const targetDir of candidateDirs) {
        const prefsFile = path.join(targetDir, "Adobe Premiere Pro Prefs");
        try {
          if (!fs.existsSync(prefsFile)) continue;
          const [prefsStat, content] = await Promise.all([
            fs.promises.stat(prefsFile),
            fs.promises.readFile(prefsFile, "utf8"),
          ]);
          const mruRegex = /<BE\.Prefs\.MRU\.Document\.(\d+)>([^<]+)<\/BE\.Prefs\.MRU\.Document\.\d+>/gi;
          let match: RegExpExecArray | null;
          while ((match = mruRegex.exec(content)) !== null) {
            const mruIndex = Number.parseInt(match[1], 10);
            const rawPath = match[2].trim();
            if (!rawPath || !fs.existsSync(rawPath)) continue;

            const normalized = normalizePath(rawPath);
            const dedupeKey = process.platform === "win32" ? normalized.toLowerCase() : normalized;
            const score = prefsStat.mtimeMs - mruIndex * 1000;
            const existing = bestScoreByPath.get(dedupeKey);
            if (!existing || score > existing.score) {
              bestScoreByPath.set(dedupeKey, { path: normalized, score });
            }
          }
        } catch (err) {
          readError = err;
        }
      }
    }
  } catch (err) {
    readError = err;
  }

  if (bestScoreByPath.size === 0 && readError) {
    throw readError;
  }

  return Array.from(bestScoreByPath.values())
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.path);
}
