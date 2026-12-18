import { createHash, randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, readFile, realpath, rename, rmdir, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { isCompanionVersion, isNewerCompanion } from "./companion-release";
import { searchCompanionFiles, type SearchCompanion } from "./search-companion";
import { getNativeExecutable, nativeHelperArguments } from "../helpers/swift-package";

const support = path.join(homedir(), "Library/Application Support");
export const SEARCH_DIRECTORY = path.join(support, "raycast-app-hopper-search");
export const SEARCH_COMPANION = path.join(SEARCH_DIRECTORY, "companion");
const hostName = "app_hopper.search";
const registration = path.join(support, "Google/Chrome/NativeMessagingHosts", hostName + ".json");
const launcher = path.join(SEARCH_DIRECTORY, "search-bridge");
const installedManifest = path.join(SEARCH_COMPANION, "manifest.json");
const receipt = path.join(SEARCH_DIRECTORY, "installed.json");

function hash(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

// Search derives a Chrome extension ID from the unpacked folder's canonical path.
export function searchExtensionId(folder: string) {
  return hash(folder)
    .slice(0, 32)
    .replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));
}

async function info(file: string) {
  return lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

async function checkedDirectory(directory: string) {
  const entry = await info(directory);
  if (entry && !entry.isDirectory()) throw new Error("Unexpected Search integration path: " + directory);
  return !!entry;
}

async function read(file: string) {
  const entry = await info(file);
  if (!entry) return;
  if (!entry.isFile()) throw new Error("Unexpected Search integration file: " + file);
  return readFile(file, "utf8");
}

// A Store build and a development build can share these files. Only replace or
// remove content that still matches the receipt from the last successful setup.
async function ownedFiles() {
  await checkedDirectory(SEARCH_DIRECTORY);
  await checkedDirectory(SEARCH_COMPANION);
  const raw = await read(receipt);
  const hashes: Record<string, string | string[]> = raw === undefined ? {} : JSON.parse(raw);
  const owned = new Map<string, string>();
  for (const file of [
    registration,
    launcher,
    ...searchCompanionFiles.map((name) => path.join(SEARCH_COMPANION, name)),
  ]) {
    const contents = await read(file);
    if (contents === undefined) continue;
    const expected = hashes[file];
    const allowed = Array.isArray(expected) ? expected : [expected];
    if (!allowed.includes(hash(contents))) throw new Error("Unmanaged or modified file: " + file);
    owned.set(file, contents);
  }
  return owned;
}

async function replace(file: string, contents: string) {
  const temp = file + "." + randomUUID();
  await writeFile(temp, contents, { mode: file === launcher ? 0o700 : 0o600, flag: "wx" });
  try {
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(() => {});
  }
}

function manifestVersion(contents?: string): string | undefined {
  if (!contents) return;
  const version: unknown = JSON.parse(contents).version;
  if (!isCompanionVersion(version)) throw new Error("Invalid installed Search companion version");
  return version;
}

export async function searchHostStatus() {
  const installed = await hasSearchHost();
  if (!installed || !(await checkedDirectory(SEARCH_COMPANION))) return { installed };
  const version = manifestVersion(await read(installedManifest));
  const missingBackground = !(await info(path.join(SEARCH_COMPANION, "background.js")));
  return { installed, version, missingBackground };
}

/** Without a package, repair only the host and retain the owned, newer companion files. */
export async function installSearchHost(companion?: SearchCompanion) {
  const existing = await ownedFiles();
  const current = manifestVersion(existing.get(installedManifest));
  if (companion && current && isNewerCompanion(current, companion.version)) {
    throw new Error("A newer Search companion is already installed. Check the connection again.");
  }
  const next = new Map<string, string>();
  for (const name of searchCompanionFiles) {
    const file = path.join(SEARCH_COMPANION, name);
    const contents = companion?.files[name] ?? existing.get(file);
    if (!contents) throw new Error("Missing Search companion files. Check for updates and try again.");
    next.set(file, contents);
  }
  await mkdir(SEARCH_COMPANION, { recursive: true, mode: 0o700 });
  await chmod(SEARCH_DIRECTORY, 0o700);
  await mkdir(path.dirname(registration), { recursive: true, mode: 0o700 });
  const id = searchExtensionId(await realpath(SEARCH_COMPANION));
  const command = [
    await getNativeExecutable(),
    ...nativeHelperArguments("search-bridge", ["--directory", SEARCH_DIRECTORY]),
  ];
  const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  next.set(launcher, "#!/bin/sh\nexec " + command.map(quote).join(" ") + "\n");
  next.set(
    registration,
    JSON.stringify(
      {
        name: hostName,
        description: "App Hopper Search integration",
        path: launcher,
        type: "stdio",
        allowed_origins: ["chrome-extension://" + id + "/"],
      },
      null,
      2,
    ),
  );
  // Record both versions before replacing any files so an interrupted upgrade
  // can be retried or removed without accepting an unrelated file.
  const hashes = Object.fromEntries([...next].map(([file, body]) => [file, hash(body)]));
  const pending: Record<string, string[]> = {};
  for (const [file, digest] of Object.entries(hashes)) {
    const old = existing.get(file);
    pending[file] = old === undefined ? [digest] : [hash(old), digest];
  }
  await replace(receipt, JSON.stringify(pending));
  for (const [file, contents] of next) {
    if (existing.get(file) !== contents) await replace(file, contents);
  }
  await chmod(launcher, 0o700);
  await replace(receipt, JSON.stringify(hashes));
}

async function hasSearchHost() {
  return (await checkedDirectory(SEARCH_DIRECTORY)) && !!(await info(receipt));
}

export async function removeSearchHost(disconnect: () => Promise<void>) {
  const owned = await ownedFiles();
  if (owned.has(registration)) await unlink(registration);
  if (!(await hasSearchHost())) return;
  await disconnect();
  owned.delete(registration);
  for (const file of owned.keys()) await unlink(file);
  await unlink(receipt);
  for (const folder of [SEARCH_COMPANION, SEARCH_DIRECTORY]) {
    await rmdir(folder).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT" && error.code !== "ENOTEMPTY") throw error;
    });
  }
}
