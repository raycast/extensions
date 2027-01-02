import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type InstalledApp = { bundleId: string; name: string; url?: string };

let cached: { at: number; apps: InstalledApp[] } | null = null;

function appDirs(): string[] {
  const home = os.homedir();
  const roots = [
    "/Applications",
    "/Applications/Utilities",
    "/System/Applications",
    "/System/Applications/Utilities",
    path.join(home, "Applications"),
  ];
  const dirs: string[] = [];
  for (const root of roots) {
    dirs.push(root);
    try {
      for (const entry of fs.readdirSync(root)) {
        // Browser-installed web apps live in folders like "Chromium Apps.localized".
        if (entry.endsWith(".localized")) dirs.push(path.join(root, entry));
      }
    } catch {
      // Directory missing.
    }
  }
  return dirs;
}

function readPlist(plistPath: string): Record<string, unknown> | null {
  try {
    const json = execFileSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", plistPath], {
      encoding: "utf8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    // Some system apps (e.g. Stocks) contain values plutil cannot render as JSON.
    const bundleId = extractPlistValue(plistPath, "CFBundleIdentifier");
    if (!bundleId) return null;
    const url = extractPlistValue(plistPath, "CrAppModeShortcutURL");
    return { CFBundleIdentifier: bundleId, ...(url ? { CrAppModeShortcutURL: url } : {}) };
  }
}

function extractPlistValue(plistPath: string, key: string): string | null {
  try {
    return (
      execFileSync("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", plistPath], {
        encoding: "utf8",
        timeout: 3000,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim() || null
    );
  } catch {
    return null;
  }
}

/** Scan installed apps, including Chromium/Helium/Brave/Edge installed web apps and their start URLs. */
export function scanInstalledApps(maxAgeMs = 30_000): InstalledApp[] {
  if (cached && Date.now() - cached.at < maxAgeMs) return cached.apps;
  const apps: InstalledApp[] = [];
  const seen = new Set<string>();
  for (const dir of appDirs()) {
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.endsWith(".app")) continue;
      const info = readPlist(path.join(dir, entry, "Contents", "Info.plist"));
      const bundleId = typeof info?.CFBundleIdentifier === "string" ? info.CFBundleIdentifier : null;
      if (!bundleId || seen.has(bundleId)) continue;
      seen.add(bundleId);
      const url = typeof info?.CrAppModeShortcutURL === "string" ? info.CrAppModeShortcutURL : undefined;
      apps.push({ bundleId, name: entry.slice(0, -4), ...(url ? { url } : {}) });
    }
  }
  cached = { at: Date.now(), apps };
  return apps;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function siteHost(site: string): string {
  return site
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
}

/** Installed web apps (PWAs) whose start URL belongs to one of the category's websites. */
export function matchWebAppsToSites(sites: string[], installed: InstalledApp[]): string[] {
  const hosts = sites.map(siteHost).filter(Boolean);
  const out: string[] = [];
  for (const app of installed) {
    if (!app.url) continue;
    const host = hostOf(app.url);
    if (!host) continue;
    if (hosts.some((h) => host === h || host.endsWith("." + h))) out.push(app.bundleId);
  }
  return out;
}
