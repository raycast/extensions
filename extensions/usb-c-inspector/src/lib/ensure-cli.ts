import { environment } from "@raycast/api";
import { createHash, randomUUID } from "crypto";
import { createWriteStream, existsSync } from "fs";
import { execFile } from "child_process";
import { chmod, mkdir, mkdtemp, open, readdir, readFile, rename, rm, rmdir, stat, writeFile } from "fs/promises";
import path from "path";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import { promisify } from "util";

import { cachedCliDir, cachedCliPath, CLI_BINARY_NAME, CLI_DIR_NAME } from "./paths";
import { resolveExistingCli } from "./resolve-cli";

const RELEASES_API = "https://api.github.com/repos/darrylmorley/whatcable/releases/latest";
const USER_AGENT = "raycast-whatcable-extension";
const EXTRACT_TIMEOUT_MS = 60_000;

const execFileAsync = promisify(execFile);

/**
 * Unzip with macOS's own ditto. extract-zip (yauzl 2.x) never finishes on Node 26
 * for deflate entries over ~1 MB, which left the install hanging forever.
 */
async function extractZip(zipPath: string, dir: string): Promise<void> {
  try {
    await execFileAsync("/usr/bin/ditto", ["-x", "-k", zipPath, dir], { timeout: EXTRACT_TIMEOUT_MS });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not unpack the WhatCable CLI download: ${reason}`);
  }
}

interface GitHubAsset {
  name: string;
  browser_download_url: string;
  digest?: string | null;
  size: number;
}

interface GitHubRelease {
  tag_name: string;
  assets: GitHubAsset[];
}

function parseSha256Digest(digest: string | null | undefined): string | null {
  if (!digest) {
    return null;
  }
  const match = digest.match(/^sha256:([a-fA-F0-9]{64})$/);
  return match ? match[1].toLowerCase() : null;
}

async function sha256File(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  hash.update(await readFile(filePath));
  return hash.digest("hex");
}

async function downloadFile(url: string, destination: string): Promise<void> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/octet-stream" },
    redirect: "follow",
  });
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (${response.status}) from GitHub Releases.`);
  }
  const nodeStream = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
  await pipeline(nodeStream, createWriteStream(destination));
}

async function fetchLatestCliAsset(): Promise<{ release: GitHubRelease; asset: GitHubAsset; sha256: string }> {
  const response = await fetch(RELEASES_API, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/vnd.github+json" },
  });
  if (!response.ok) {
    throw new Error(`Could not reach GitHub Releases (${response.status}).`);
  }
  const release = (await response.json()) as GitHubRelease;
  const asset = release.assets.find((item) => /^whatcable-cli-.*\.zip$/i.test(item.name));
  if (!asset) {
    throw new Error("No whatcable-cli zip found in the latest GitHub release.");
  }
  const sha256 = parseSha256Digest(asset.digest);
  if (!sha256) {
    throw new Error("GitHub release asset is missing a sha256 digest; refusing to install.");
  }
  return { release, asset, sha256 };
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Owner file body is `<pid>\n<last heartbeat, epoch ms>\n`; fall back to mtime if it cannot be read. */
async function readLockOwner(ownerPath: string): Promise<{ pid: number | null; heartbeatAgeMs: number }> {
  let pid: number | null = null;
  try {
    const [pidLine, heartbeatLine] = (await readFile(ownerPath, "utf8")).trim().split("\n");
    const parsedPid = Number(pidLine);
    if (Number.isInteger(parsedPid) && parsedPid > 0) {
      pid = parsedPid;
    }
    const heartbeatAt = Number(heartbeatLine);
    if (Number.isFinite(heartbeatAt) && heartbeatAt > 0) {
      return { pid, heartbeatAgeMs: Date.now() - heartbeatAt };
    }
  } catch {
    // Fall through to mtime.
  }
  try {
    const info = await stat(ownerPath);
    return { pid, heartbeatAgeMs: Date.now() - info.mtimeMs };
  } catch {
    return { pid, heartbeatAgeMs: Number.POSITIVE_INFINITY };
  }
}

/**
 * Raycast runs every command inside one long-lived Node process, so a live PID
 * says nothing about whether the command that took the lock is still running:
 * closing a command mid-install stops its heartbeat while the PID lives on.
 * A dead PID is conclusive; otherwise only a fresh heartbeat counts.
 */
async function isLockOwnerStillHolding(ownerPath: string): Promise<boolean> {
  const { pid, heartbeatAgeMs } = await readLockOwner(ownerPath);
  if (pid !== null && !isPidAlive(pid)) {
    return false;
  }
  return heartbeatAgeMs < STALE_LOCK_MS;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

const LOCK_DIR_NAME = "whatcable-cli.lock";
const LOCK_WAIT_MS = 5 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 2_000;
/** Five missed heartbeats. This is how long a reopened command waits behind an install that was closed midway. */
const STALE_LOCK_MS = 10_000;
/** Commands share a PID, so each command instance identifies its lock with its own token. */
const LOCK_TOKEN = randomUUID();
const TEMP_DIR_PREFIX = "whatcable-dl-";
const OUTGOING_DIR_PREFIX = `.${CLI_DIR_NAME}-outgoing-`;
const LOST_INSTALL_LOCK_MESSAGE = "Lost WhatCable CLI install lock before replacing the shared cache.";

function lockDirPath(): string {
  return path.join(environment.supportPath, LOCK_DIR_NAME);
}

const OWNER_FILE_PREFIX = "owner-";
const OWNER_FILE_NAME = `${OWNER_FILE_PREFIX}${LOCK_TOKEN}`;

function ownerFilePath(): string {
  return path.join(lockDirPath(), OWNER_FILE_NAME);
}

/** True while this command's own owner file is still published; another command in the same process has a different token. */
async function ownsInstallLock(): Promise<boolean> {
  return existsSync(ownerFilePath());
}

async function refreshLockHeartbeat(): Promise<void> {
  try {
    // `r+` refuses to create: a resumed heartbeat must not plant a new owner file.
    const handle = await open(ownerFilePath(), "r+");
    try {
      const payload = `${process.pid}\n${Date.now()}\n`;
      // Overwrite in place, then shrink. Truncating first would let
      // ownsInstallLock read an empty file and drop a live lock.
      await handle.write(payload, 0, "utf8");
      await handle.truncate(payload.length);
    } finally {
      await handle.close();
    }
  } catch {
    // Owner file or lock dir is gone; do not recreate it.
  }
}

function startLockHeartbeat(): () => void {
  let stopped = false;
  const timer = setInterval(() => {
    if (stopped) {
      return;
    }
    void refreshLockHeartbeat();
  }, HEARTBEAT_INTERVAL_MS);
  timer.unref();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

function isLockHeldError(code: string | undefined): boolean {
  return code === "EEXIST" || code === "ENOTEMPTY" || code === "EISDIR";
}

/**
 * Reap stale `owner-*` files without unlinking a live replacement.
 * Each owner file has a unique name, so only that file is removed. `rmdir`
 * then fails if a live owner remains.
 */
async function tryReapStaleLock(lockDir: string): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(lockDir);
  } catch {
    return;
  }

  const owners = entries.filter((entry) => entry.startsWith(OWNER_FILE_PREFIX));
  for (const ownerName of owners) {
    const ownerPath = path.join(lockDir, ownerName);
    if (await isLockOwnerStillHolding(ownerPath)) {
      continue;
    }
    await rm(ownerPath, { force: true });
  }

  try {
    await rmdir(lockDir);
  } catch {
    // Still held, already gone, or a waiter published into it.
  }
}

async function acquireInstallLock(): Promise<void> {
  const lockDir = lockDirPath();
  await mkdir(environment.supportPath, { recursive: true });
  const deadline = Date.now() + LOCK_WAIT_MS;

  while (true) {
    const stagingDir = await mkdtemp(path.join(environment.supportPath, `${LOCK_DIR_NAME}-`));
    try {
      await writeFile(path.join(stagingDir, OWNER_FILE_NAME), `${process.pid}\n${Date.now()}\n`, "utf8");
      // Publish owner file and directory in one rename so waiters never see an empty lock.
      await rename(stagingDir, lockDir);
      return;
    } catch (error) {
      await rm(stagingDir, { recursive: true, force: true });
      const code = (error as NodeJS.ErrnoException).code;
      if (!isLockHeldError(code)) {
        throw error;
      }
      if (Date.now() > deadline) {
        throw new Error("Timed out waiting for WhatCable CLI install lock.");
      }
      await tryReapStaleLock(lockDir);
      await sleep(100);
    }
  }
}

async function releaseInstallLock(): Promise<void> {
  await rm(ownerFilePath(), { force: true });
  try {
    await rmdir(lockDirPath());
  } catch {
    // Another waiter may already be inside the directory.
  }
}

async function withInstallLock<T>(fn: () => Promise<T>): Promise<T> {
  await acquireInstallLock();
  const stopHeartbeat = startLockHeartbeat();
  try {
    return await fn();
  } finally {
    stopHeartbeat();
    await releaseInstallLock();
  }
}

/** Swap the live cache only after staging is complete, so a crash never leaves an empty target. */
async function replaceCachedCli(stagingDir: string): Promise<void> {
  const targetDir = cachedCliDir();
  const outgoingDir = path.join(environment.supportPath, `${OUTGOING_DIR_PREFIX}${LOCK_TOKEN}`);
  await rm(outgoingDir, { recursive: true, force: true });

  // A suspended holder can be reaped after STALE_LOCK_MS while still running.
  // Refuse to touch the shared cache unless we still own the lock.
  if (!(await ownsInstallLock())) {
    throw new Error(LOST_INSTALL_LOCK_MESSAGE);
  }

  if (existsSync(targetDir)) {
    await rename(targetDir, outgoingDir);
  }

  try {
    await rename(stagingDir, targetDir);
  } catch (error) {
    if (existsSync(outgoingDir) && !existsSync(targetDir)) {
      await rename(outgoingDir, targetDir);
    }
    throw error;
  }

  await rm(outgoingDir, { recursive: true, force: true });
}

/** Install folders carry their installer's lock token, so cleanup can tell whose they are. */
function installDirOwnerToken(entry: string): string | null {
  if (entry.startsWith(OUTGOING_DIR_PREFIX)) {
    return entry.slice(OUTGOING_DIR_PREFIX.length);
  }
  if (entry.startsWith(TEMP_DIR_PREFIX)) {
    // `whatcable-dl-<token>-<mkdtemp suffix>`; folders from older versions have no token.
    const rest = entry.slice(TEMP_DIR_PREFIX.length);
    const separator = rest.lastIndexOf("-");
    return separator > 0 ? rest.slice(0, separator) : "";
  }
  return null;
}

/**
 * A command closed mid-install never reaches its `finally`, so its download
 * folder stays behind. Remove every install folder whose installer no longer
 * has an owner file in the lock.
 *
 * Owners are listed after the folders on purpose: an installer publishes its
 * owner file before it creates a folder, so any folder seen in the first
 * listing that is still in use has its owner in the second. That holds even if
 * this command was suspended and reaped in between, so it can never delete a
 * live installer's folder.
 */
async function removeAbandonedInstallDirs(supportRoot: string): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(supportRoot);
  } catch {
    return;
  }
  let liveTokens: Set<string>;
  try {
    const owners = (await readdir(lockDirPath())).filter((entry) => entry.startsWith(OWNER_FILE_PREFIX));
    liveTokens = new Set(owners.map((entry) => entry.slice(OWNER_FILE_PREFIX.length)));
  } catch {
    // No lock means no installer is known to be live, this command included: leave everything alone.
    return;
  }
  const abandoned = entries.filter((entry) => {
    const token = installDirOwnerToken(entry);
    return token !== null && !liveTokens.has(token);
  });
  await Promise.all(abandoned.map((entry) => rm(path.join(supportRoot, entry), { recursive: true, force: true })));
}

async function installFromGitHub(): Promise<string> {
  const { release, asset, sha256 } = await fetchLatestCliAsset();
  const supportRoot = environment.supportPath;
  await mkdir(supportRoot, { recursive: true });
  await removeAbandonedInstallDirs(supportRoot);

  // Stage on the same volume as the live cache so the final rename stays atomic.
  const tempRoot = await mkdtemp(path.join(supportRoot, `${TEMP_DIR_PREFIX}${LOCK_TOKEN}-`));
  const zipPath = path.join(tempRoot, asset.name);
  const extractRoot = path.join(tempRoot, "extract");
  const stagingDir = path.join(tempRoot, CLI_DIR_NAME);

  try {
    await downloadFile(asset.browser_download_url, zipPath);
    const actualHash = await sha256File(zipPath);
    if (actualHash !== sha256) {
      throw new Error("SHA-256 mismatch for WhatCable CLI download. Installation aborted.");
    }

    await mkdir(extractRoot, { recursive: true });
    await extractZip(zipPath, extractRoot);

    const extractedBinary = path.join(extractRoot, CLI_DIR_NAME, CLI_BINARY_NAME);
    if (!existsSync(extractedBinary)) {
      throw new Error("Downloaded archive did not contain the whatcable binary.");
    }

    // Keep companion bundles next to the binary (required by the CLI packaging).
    await rename(path.join(extractRoot, CLI_DIR_NAME), stagingDir);

    const stagedBinary = path.join(stagingDir, CLI_BINARY_NAME);
    await chmod(stagedBinary, 0o755);
    await writeFile(path.join(stagingDir, "VERSION"), `${release.tag_name}\n`, "utf8");
    await replaceCachedCli(stagingDir);

    return cachedCliPath();
  } catch (error) {
    // Reaped while suspended: the next installer owns the cache and has cleared our
    // download folder, so whatever failed here is a symptom. Use its result if it is ready.
    if (!(await ownsInstallLock())) {
      const existing = resolveExistingCli();
      if (existing) {
        return existing;
      }
      throw new Error(LOST_INSTALL_LOCK_MESSAGE);
    }
    throw error;
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

/** Coalesce concurrent installs onto a single in-flight promise (same JS process). */
let installInFlight: Promise<string> | null = null;

/**
 * Resolve a usable WhatCable CLI path, downloading the official release when needed.
 *
 * Force re-download must NOT delete the working cache first — `installFromGitHub`
 * only replaces the cache after the new archive is downloaded, checksum-verified,
 * and staged. A failed download therefore leaves the previous CLI intact.
 */
export async function ensureCli(options?: { forceDownload?: boolean }): Promise<string> {
  const forceDownload = options?.forceDownload ?? false;

  if (!forceDownload) {
    const existing = resolveExistingCli();
    if (existing) {
      return existing;
    }
  }

  if (!installInFlight) {
    installInFlight = withInstallLock(async () => {
      // Another command process may have finished installing while we waited for the lock.
      if (!forceDownload) {
        const existing = resolveExistingCli();
        if (existing) {
          return existing;
        }
      }
      return installFromGitHub();
    }).finally(() => {
      installInFlight = null;
    });
  } else if (forceDownload) {
    await installInFlight;
    return ensureCli({ forceDownload: true });
  }

  return installInFlight;
}
