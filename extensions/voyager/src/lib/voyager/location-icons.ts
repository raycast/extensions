import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { VoyagerLocation } from "./protocol.ts";

const iCloudIconPath =
  "/System/Library/PrivateFrameworks/iCloudDriveCore.framework/Versions/A/Resources/iCloudDrive.icns";

type InstalledApp = { name: string; path: string };

function normalizedName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();
}

/** Matches the old bridge's cloud roots to the app with the most specific matching name. */
export async function fillMissingLocationIcons(
  locations: VoyagerLocation[],
  home: string,
  getApplications: () => Promise<readonly InstalledApp[]>,
  getAppIcon: (path: string) => Promise<string | null>,
): Promise<VoyagerLocation[]> {
  const cloudRoot = join(home, "Library", "CloudStorage");
  const iCloudRoot = join(home, "Library", "Mobile Documents", "com~apple~CloudDocs");
  const missingCloudIcon = locations.some(({ path, icon }) => !icon && dirname(path) === cloudRoot);
  const apps = missingCloudIcon ? await getApplications().catch(() => []) : [];
  const aliases = apps
    .flatMap(({ path, name }) => [name, basename(path, ".app")].map((alias) => ({ path, name: normalizedName(alias) })))
    .filter(({ name }) => name.length >= 5)
    .sort((a, b) => b.name.length - a.name.length);

  return Promise.all(
    locations.map(async (location) => {
      if (location.icon) return location;
      if (location.path === iCloudRoot && existsSync(iCloudIconPath)) {
        return { ...location, icon: pathToFileURL(iCloudIconPath).href };
      }
      if (dirname(location.path) !== cloudRoot) return location;
      const provider = normalizedName(basename(location.path));
      const app = aliases.find(({ name }) => provider.startsWith(name));
      const icon = app ? await getAppIcon(app.path).catch(() => null) : null;
      return icon ? { ...location, icon } : location;
    }),
  );
}
