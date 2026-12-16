import { existsSync } from "node:fs";
import { join } from "node:path";
import { fetchOk } from "./system";
import { AppStoreUpdate, InstalledApp } from "./types";
import { compareVersions, isNewer } from "./versions";

type StoreEntry = { version: string; minimumOsVersion: string; trackViewUrl: string; releaseNotes?: string };

export function isAppStoreApp(app: InstalledApp): boolean {
  return existsSync(join(app.path, "Contents", "_MASReceipt", "receipt"));
}

function storeCountry(): string {
  return new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale).region ?? "US";
}

async function lookUp(bundleId: string): Promise<StoreEntry | undefined> {
  for (const entity of ["desktopSoftware", "macSoftware"]) {
    const query = new URLSearchParams({ limit: "1", entity, country: storeCountry(), bundleId });
    const response = await fetchOk(`https://itunes.apple.com/lookup?${query}`);
    const { results } = (await response.json()) as { results: StoreEntry[] };
    if (results[0]) return results[0];
  }
  return undefined;
}

export async function checkAppStore(app: InstalledApp, systemVersion: string): Promise<AppStoreUpdate | undefined> {
  const entry = await lookUp(app.bundleId);
  if (!entry || !isNewer(entry.version, app.version)) return undefined;
  if (compareVersions(entry.minimumOsVersion, systemVersion) > 0) return undefined;
  return {
    source: "app-store",
    id: `app-store:${app.path}`,
    name: app.name,
    installedVersion: app.version,
    newVersion: entry.version,
    releaseNotes: entry.releaseNotes ? { format: "text", value: entry.releaseNotes } : undefined,
    app,
    storeUrl: entry.trackViewUrl.replace(/^https:/, "macappstore:"),
  };
}
