import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { execBinary, getRaycastPaths } from "../helpers/applescript";
import { geckoConfig, type GeckoBrowserId } from "./gecko-config";
import { FIREFOX_ADDON_ID, FIREFOX_DIRECTORY, ZEN_DIRECTORY } from "./firefox-integration";
import { downloadCompanionArchive, httpsUrl, readCompanionFeed } from "./companion-download";
import { hasFirefoxCompanionUpdate, isCompanionVersion, type FirefoxCompanionRelease } from "./companion-release";

const MAX_XPI_BYTES = 10 * 1024 * 1024;

function validateRelease(value: unknown): FirefoxCompanionRelease {
  const release = value as Partial<FirefoxCompanionRelease> | null;
  if (
    !release ||
    !isCompanionVersion(release.version) ||
    typeof release.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(release.sha256) ||
    typeof release.xpiUrl !== "string" ||
    !httpsUrl(release.xpiUrl).pathname.toLowerCase().endsWith(".xpi")
  ) {
    throw new Error("Firefox companion release needs a version, HTTPS XPI URL, and SHA-256 checksum");
  }
  return release as FirefoxCompanionRelease;
}

export async function getFirefoxCompanionRelease(
  fetcher: typeof fetch = fetch,
): Promise<FirefoxCompanionRelease | null> {
  const assets = getRaycastPaths().assetsPath ?? path.resolve("assets");
  const config = JSON.parse(await readFile(path.join(assets, "companion-integration.json"), "utf8"));
  if (config.companion === null) return null;
  const bundled = validateRelease(config.companion);
  try {
    const remote = await readCompanionFeed("companion-integration.json", fetcher);
    if (!remote) return bundled;
    const latest = validateRelease(remote);
    const expectedUrl = `https://github.com/chenghsj/app-hopper/releases/download/companion-v${latest.version}/app-hopper-companion-${latest.version}.xpi`;
    if (
      latest.xpiUrl === expectedUrl &&
      latest.version.split(".")[0] === bundled.version.split(".")[0] &&
      hasFirefoxCompanionUpdate([bundled.version], latest)
    ) {
      return latest;
    }
  } catch {
    // Offline or invalid feed: the bundled release is still independently verifiable.
  }
  return bundled;
}

async function validatePackage(
  file: string,
  release: FirefoxCompanionRelease,
  browserId: GeckoBrowserId,
): Promise<void> {
  const info = await stat(file);
  if (!info.isFile() || info.size > MAX_XPI_BYTES) throw new Error("Firefox companion package is too large");
  const digest = createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
  if (digest !== release.sha256) throw new Error("Firefox companion checksum did not match. Download was discarded.");
  const { stdout } = await execBinary("/usr/bin/unzip", ["-p", file, "manifest.json"]);
  const manifest = JSON.parse(stdout);
  const id = manifest.browser_specific_settings?.gecko?.id ?? manifest.applications?.gecko?.id;
  if (
    id !== (browserId === "firefox" ? FIREFOX_ADDON_ID : geckoConfig(browserId).addonId) ||
    manifest.version !== release.version
  ) {
    throw new Error("Firefox companion identity or version did not match the release");
  }
  // Firefox verifies Mozilla's cryptographic signature when the user confirms installation.
}

const downloads = new Map<string, Promise<string>>();

export async function downloadFirefoxCompanion(
  release: FirefoxCompanionRelease,
  fetcher: typeof fetch = fetch,
  browserId: GeckoBrowserId = "firefox",
): Promise<string> {
  validateRelease(release);
  const key = JSON.stringify([browserId, release]);
  const pending = downloads.get(key);
  if (pending) return pending;
  const download = (async () => {
    const directory = path.join(browserId === "zen" ? ZEN_DIRECTORY : FIREFOX_DIRECTORY, "companion");
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await chmod(directory, 0o700);
    const file = path.join(directory, `app-hopper-${browserId}-${release.version}-${release.sha256.slice(0, 12)}.xpi`);
    try {
      await validatePackage(file, release, browserId);
      return file;
    } catch {
      // A missing or damaged cached file must be downloaded and verified again.
    }
    const temp = `${file}.${randomUUID()}.tmp`;
    try {
      await downloadCompanionArchive(release.xpiUrl, temp, MAX_XPI_BYTES, fetcher);
      await validatePackage(temp, release, browserId);
      await rename(temp, file);
      return file;
    } finally {
      await rm(temp, { force: true });
    }
  })();
  downloads.set(key, download);
  try {
    return await download;
  } finally {
    downloads.delete(key);
  }
}
