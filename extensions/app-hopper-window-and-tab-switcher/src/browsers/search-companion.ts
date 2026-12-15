import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { execBinary } from "../helpers/applescript";
import { downloadCompanionArchive, readCompanionFeed } from "./companion-download";
import {
  isCompanionVersion,
  isNewerCompanion,
  searchReleaseLocation,
  type SearchCompanionRelease,
} from "./companion-release";

const maxBytes = 1024 * 1024;
// Install the manifest last so an interrupted update still advertises the previous version.
export const searchCompanionFiles = ["background.js", "manifest.json"] as const;
export type SearchCompanion = { version: string; files: Record<(typeof searchCompanionFiles)[number], string> };

function companion(manifest: string, background: string): SearchCompanion {
  const parsed = JSON.parse(manifest);
  // Changes to browser permissions or entry points require a new App Hopper build.
  const expected = {
    manifest_version: 3,
    name: "App Hopper for Search",
    version: parsed?.version,
    description: parsed?.description,
    permissions: ["tabs", "nativeMessaging"],
    incognito: "not_allowed",
    background: { service_worker: "background.js" },
  };
  if (
    !isCompanionVersion(parsed?.version) ||
    typeof parsed.description !== "string" ||
    !isDeepStrictEqual(parsed, expected)
  ) {
    throw new Error("Unexpected Search companion manifest or permissions");
  }
  if (!background.trim() || Buffer.byteLength(background) + Buffer.byteLength(manifest) > maxBytes) {
    throw new Error("Search companion files are empty or too large");
  }
  return { version: parsed.version, files: { "manifest.json": manifest, "background.js": background } };
}

export async function bundledSearchCompanion(assets: string) {
  const read = (name: string) => readFile(path.join(assets, "search-companion", name), "utf8");
  return companion(await read("manifest.json"), await read("background.js"));
}

export function validateSearchRelease(value: unknown): SearchCompanionRelease {
  const release = value as Partial<SearchCompanionRelease> | null;
  if (
    !isCompanionVersion(release?.version) ||
    release.zipUrl !== searchReleaseLocation(release.version).zipUrl ||
    typeof release.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(release.sha256)
  ) {
    throw new Error("Invalid Search companion release");
  }
  return { version: release.version, zipUrl: release.zipUrl, sha256: release.sha256 };
}

export async function getSearchCompanionRelease(bundledVersion: string, fetcher: typeof fetch = fetch) {
  try {
    const remote = await readCompanionFeed("search-companion-integration.json", fetcher);
    if (!remote) return;
    const release = validateSearchRelease(remote);
    if (release.version.split(".")[0] !== bundledVersion.split(".")[0]) return;
    if (release.version === bundledVersion || isNewerCompanion(release.version, bundledVersion)) return release;
  } catch {
    // A missing or incompatible feed leaves the bundled companion available offline.
  }
}

export async function readSearchArchive(file: string, release: SearchCompanionRelease) {
  const bytes = await readFile(file);
  if (bytes.length > maxBytes || createHash("sha256").update(bytes).digest("hex") !== release.sha256) {
    throw new Error("Search companion checksum or size did not match the release");
  }
  const unzip = async (...args: string[]) => (await execBinary("/usr/bin/unzip", args)).stdout;
  const names = (await unzip("-Z1", file)).trimEnd().split("\n");
  if (names.length !== searchCompanionFiles.length || !searchCompanionFiles.every((name) => names.includes(name))) {
    throw new Error("Unexpected files in Search companion ZIP");
  }
  // Only read these two entries to stdout. An archive never controls a destination path.
  const result = companion(await unzip("-p", file, "manifest.json"), await unzip("-p", file, "background.js"));
  if (result.version !== release.version) throw new Error("Search companion version did not match the release");
  return result;
}

export async function downloadSearchCompanion(release: SearchCompanionRelease, fetcher: typeof fetch = fetch) {
  validateSearchRelease(release);
  const directory = await mkdtemp(path.join(tmpdir(), "app-hopper-search-"));
  try {
    const file = path.join(directory, "companion.zip");
    await downloadCompanionArchive(release.zipUrl, file, maxBytes, fetcher, [
      "github.com",
      "release-assets.githubusercontent.com",
      "objects.githubusercontent.com",
    ]);
    return await readSearchArchive(file, release);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
