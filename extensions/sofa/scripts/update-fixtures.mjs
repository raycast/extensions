#!/usr/bin/env node
/**
 * Refreshes test/fixtures/ with a trimmed copy of the live SOFA feeds, so the tests run against the real
 * feed format without megabytes of JSON in the repository.
 *
 *   npm run update-fixtures            downloads the feeds
 *   npm run update-fixtures -- <dir>   reads <dir>/<platform>.json instead (already downloaded feeds)
 *
 * The tests in test/fixtures.test.ts only check properties that hold for any snapshot.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE_URL = "https://sofafeed.macadmins.io/v2";
const PLATFORMS = ["macos", "ios", "safari", "tvos", "watchos", "visionos"];
const MAX_FAMILIES = 2;
const MAX_RELEASES = 3;
const MAX_CVES = 12;
const MAX_INSTALLERS = 4;

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const target = join(root, "test", "fixtures");
const sourceDir = process.argv[2];

async function read(platform) {
  if (sourceDir) return JSON.parse(readFileSync(join(sourceDir, `${platform}.json`), "utf8"));
  const response = await fetch(`${BASE_URL}/${platform}_data_feed.json`, {
    headers: { "User-Agent": "Raycast-SOFA-Extension/fixtures" },
  });
  if (!response.ok) throw new Error(`${platform}: HTTP ${response.status}`);
  return response.json();
}

/** Keeps the exploited CVEs and the first few others. */
function trimRelease(release, keptCves) {
  if (!release) return release;
  const exploited = new Set(release.ActivelyExploitedCVEs ?? []);
  const entries = Object.entries(release.CVEs ?? {});
  const kept = [
    ...entries.filter(([id]) => exploited.has(id)),
    ...entries.filter(([id]) => !exploited.has(id)).slice(0, MAX_CVES),
  ];
  for (const [id] of kept) keptCves.add(id);
  const { Advisory, ...rest } = release;
  return {
    ...rest,
    ...(Advisory ? { Advisory: { Severity: Advisory.Severity, URL: Advisory.URL } } : {}),
    CVEs: Object.fromEntries(kept),
  };
}

function trim(feed) {
  const keptCves = new Set();
  const listKey = feed.OSVersions ? "OSVersions" : "AppVersions";
  const families = feed[listKey].slice(0, MAX_FAMILIES).map((family) => ({
    ...family,
    Latest: trimRelease(family.Latest, keptCves),
    SecurityReleases: (family.SecurityReleases ?? []).slice(0, MAX_RELEASES).map((r) => trimRelease(r, keptCves)),
    SupportedModels: undefined,
  }));
  const apps = feed.InstallationApps;
  return {
    SchemaVersion: feed.SchemaVersion,
    Version: feed.Version,
    UpdateHash: feed.UpdateHash,
    LastCheck: feed.LastCheck,
    [listKey]: families,
    Models: feed.Models,
    Devices: feed.Devices,
    XProtectPlistConfigData: feed.XProtectPlistConfigData,
    XProtectPayloads: feed.XProtectPayloads,
    ProductKeys: feed.ProductKeys,
    InstallationApps: apps && {
      LatestUMA: apps.LatestUMA,
      AllPreviousUMA: (apps.AllPreviousUMA ?? []).slice(0, MAX_INSTALLERS),
      LatestMacIPSW: apps.LatestMacIPSW,
    },
    CVEDetails: Object.fromEntries(Object.entries(feed.CVEDetails ?? {}).filter(([id]) => keptCves.has(id))),
  };
}

mkdirSync(target, { recursive: true });
for (const platform of PLATFORMS) {
  // With a folder of downloaded feeds, platforms without a file keep their fixture.
  if (sourceDir && !existsSync(join(sourceDir, `${platform}.json`))) continue;
  const trimmed = trim(await read(platform));
  const text = JSON.stringify(trimmed, null, 1);
  writeFileSync(join(target, `${platform}.json`), `${text}\n`);
  console.log(`${platform}: ${(text.length / 1024).toFixed(0)} KB`);
}
