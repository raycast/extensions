import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { readInfoPlist } from "./info-plist";
import { InstalledApp } from "./types";

export const APPLICATION_FOLDERS = ["/Applications", join(homedir(), "Applications")];

const EXCLUDED_FOLDERS = new Set(["Setapp"]);

export async function readInstalledApp(appPath: string): Promise<InstalledApp | undefined> {
  if (!existsSync(join(appPath, "Contents", "Info.plist"))) return undefined;
  const info = await readInfoPlist(appPath);
  const bundleId = info.get("CFBundleIdentifier");
  const build = info.get("CFBundleVersion");
  const version = info.get("CFBundleShortVersionString") ?? build;
  if (!bundleId || !version) return undefined;
  const name = appPath.slice(appPath.lastIndexOf("/") + 1, -".app".length);
  return { name, path: appPath, bundleId, version, build: build ?? version };
}

async function findAppPaths(folder: string, depth: number): Promise<string[]> {
  if (!existsSync(folder)) return [];
  const entries = (await readdir(folder, { withFileTypes: true })).filter(
    (entry) => !entry.name.startsWith(".") && !EXCLUDED_FOLDERS.has(entry.name),
  );
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = join(folder, entry.name);
      if (entry.name.endsWith(".app")) return [path];
      return entry.isDirectory() && depth > 1 ? findAppPaths(path, depth - 1) : [];
    }),
  );
  return nested.flat();
}

export async function findInstalledApps(folders: string[]): Promise<InstalledApp[]> {
  const paths = (await Promise.all(folders.map((folder) => findAppPaths(folder, 2)))).flat();
  const apps = await Promise.all(paths.map(readInstalledApp));
  return apps.filter((app) => app !== undefined);
}
