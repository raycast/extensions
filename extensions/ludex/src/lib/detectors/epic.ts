import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import type { InstalledGame } from "../types";

interface EpicManifestItem {
  DisplayName?: string;
  AppName?: string;
  CatalogItemId?: string;
  InstallLocation?: string;
  LaunchExecutable?: string;
  bIsIncompleteInstall?: boolean;
}

interface EpicInstallation {
  installationId?: string;
  deleted?: boolean;
  complete?: boolean;
  dir?: string;
  namespace?: string;
  itemId?: string;
  artifactId?: string;
  launchExecutable?: string;
}

interface EpicCatalog {
  items?: Record<string, { item?: { title?: string } }>;
}

function getDataDir(): string | null {
  if (process.platform !== "win32") return null;
  const base =
    process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local");
  return path.join(base, "com.epicgames.eglv2");
}

function getManifestsDir(): string | null {
  if (process.platform === "win32") {
    const base = process.env.PROGRAMDATA ?? "C:\\ProgramData";
    return path.join(base, "Epic", "EpicGamesLauncher", "Data", "Manifests");
  }
  if (process.platform === "darwin") {
    return path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "Epic",
      "EpicGamesLauncher",
      "Data",
      "Manifests",
    );
  }
  // Linux via Heroic launcher
  return path.join(
    os.homedir(),
    ".config",
    "heroic",
    "legendaryConfig",
    "legendary",
    "metadata",
  );
}

function executableIcon(
  installPath: string,
  executable: string | undefined,
): string | undefined {
  if (!executable) return undefined;
  const exe = path.join(installPath, executable);
  return fs.existsSync(exe) ? exe : undefined;
}

function launchUri(entry: EpicInstallation): string | undefined {
  const { namespace, itemId, artifactId } = entry;
  if (!artifactId) return undefined;
  const app =
    namespace && itemId ? `${namespace}:${itemId}:${artifactId}` : artifactId;
  return `com.epicgames.launcher://apps/${app}?action=launch`;
}

function readCatalog(file: string): EpicCatalog {
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) ?? {};
  } catch {
    return {};
  }
}

function detectFromLog(dataDir: string, log: string): InstalledGame[] {
  const installations = new Map<string, EpicInstallation>();
  for (const line of fs.readFileSync(log, "utf-8").split("\n")) {
    try {
      const entry: EpicInstallation | null = JSON.parse(line);
      if (entry?.installationId) installations.set(entry.installationId, entry);
    } catch {
      /* a blank or half-written line */
    }
  }

  const catalog = readCatalog(
    path.join(dataDir, "cache", "prod", "catalog-cache.json"),
  );

  const games: InstalledGame[] = [];
  for (const entry of installations.values()) {
    if (entry.deleted || !entry.complete || !entry.dir) continue;
    const title = entry.itemId
      ? catalog.items?.[entry.itemId]?.item?.title
      : undefined;
    games.push({
      name: title || path.basename(entry.dir),
      store: "epic",
      storeGameId: entry.itemId ?? entry.artifactId,
      installPath: entry.dir,
      launchTarget: launchUri(entry),
      iconPath: executableIcon(entry.dir, entry.launchExecutable),
    });
  }
  return games;
}

function detectFromManifests(manifestsDir: string): InstalledGame[] {
  if (!fs.existsSync(manifestsDir)) return [];

  const games: InstalledGame[] = [];
  try {
    const entries = fs.readdirSync(manifestsDir);
    for (const entry of entries) {
      if (!entry.endsWith(".item")) continue;
      try {
        const manifest: EpicManifestItem = JSON.parse(
          fs.readFileSync(path.join(manifestsDir, entry), "utf-8"),
        );
        if (manifest.bIsIncompleteInstall) continue;
        if (!manifest.DisplayName || !manifest.InstallLocation) continue;
        games.push({
          name: manifest.DisplayName,
          store: "epic",
          storeGameId: manifest.CatalogItemId ?? manifest.AppName,
          installPath: manifest.InstallLocation,
          launchTarget: manifest.AppName
            ? `com.epicgames.launcher://apps/${manifest.AppName}?action=launch&silent=true`
            : undefined,
          iconPath: executableIcon(
            manifest.InstallLocation,
            manifest.LaunchExecutable,
          ),
        });
      } catch {
        /* skip malformed manifest */
      }
    }
  } catch {
    /* ignore */
  }

  return games;
}

export async function detectEpicGames(): Promise<InstalledGame[]> {
  // The log replaces the legacy folder instead of adding to it: see docs/architecture.md.
  const dataDir = getDataDir();
  if (dataDir) {
    const log = path.join(dataDir, "installations.jsonl");
    if (fs.existsSync(log)) return detectFromLog(dataDir, log);
  }

  const manifestsDir = getManifestsDir();
  return manifestsDir ? detectFromManifests(manifestsDir) : [];
}
