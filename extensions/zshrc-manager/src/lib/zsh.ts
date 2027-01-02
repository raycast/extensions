/**
 * Zsh configuration file operations
 *
 * Provides functions to read and validate zshrc files with enhanced
 * error handling and security checks.
 */

import { homedir } from "node:os";
import { randomBytes, createHash } from "node:crypto";
import { open, readFile, stat, rename, unlink, access, copyFile, chmod } from "node:fs/promises";
import { getPreferenceValues, confirmAlert, Alert } from "@raycast/api";
import { FILE_CONSTANTS, ERROR_MESSAGES } from "../constants";
import {
  FileNotFoundError,
  PermissionError,
  FileTooLargeError,
  ReadError,
  WriteError,
  SaveCancelledError,
} from "../utils/errors";
import { inspectFilePath, inspectBackupPath, validateFileSize, validateZshrcContent } from "../utils/sanitize";
import { constants } from "node:fs";
import { log } from "../utils/logger";

/** Backup file extension */
const BACKUP_EXTENSION = ".bak";

/** Mapping of config file types to their filenames */
const CONFIG_FILES: Record<string, string> = {
  zshrc: ".zshrc",
  zprofile: ".zprofile",
  zshenv: ".zshenv",
};

/**
 * Outcome details from `restoreFromBackup()`.
 */
export interface RestoreBackupResult {
  /** Resolved path of the backup file that was restored */
  backupPath: string;
  /** Whether a live config file existed prior to restore */
  hadPreviousConfig: boolean;
  /** Whether the previous live config was rotated into `.bak` */
  backupRotated: boolean;
  /** Whether the previous live config was saved to History */
  historySaved: boolean;
  /** Whether History snapshot was skipped because the live config exceeded the size limit */
  liveTooLargeForHistory: boolean;
  /** Whether History snapshot was skipped because the live config contained non-UTF-8 bytes */
  liveNotUtf8ForHistory?: boolean;
  /** Path where the previous live config was preserved if `.bak` could not be rotated safely */
  preservedRecoveryPath?: string;
}

export interface RestoreBackupOptions {
  /** Expected canonical backup path confirmed by the user; aborts if target changed */
  expectedBackupPath?: string;
}

/**
 * Gets the shell config file path from preferences or default location.
 * Supports .zshrc, .zprofile, and .zshenv files.
 *
 * @returns The config file path
 */
export function getZshrcPath(): string {
  const prefs = getPreferenceValues<Preferences>();

  // Custom path takes precedence if enabled
  if (prefs["enableCustomZshrcPath"] && prefs["customZshrcPath"]) {
    let customPath = prefs["customZshrcPath"];

    // Expand ~ to home directory
    if (customPath.startsWith("~")) {
      customPath = customPath.replace("~", homedir());
    }

    return customPath;
  }

  // Use selected config file type, default to .zshrc
  const configType = (prefs["configFileType"] as string) || "zshrc";
  const filename = CONFIG_FILES[configType] || FILE_CONSTANTS.ZSHRC_FILENAME;

  return `${homedir()}/${filename}`;
}

/**
 * Gets the current config file type being managed
 *
 * @returns The config file type (zshrc, zprofile, or zshenv)
 */
export function getConfigFileType(): string {
  const prefs = getPreferenceValues<Preferences>();

  if (prefs["enableCustomZshrcPath"] && prefs["customZshrcPath"]) {
    // Determine type from custom path filename
    const path = prefs["customZshrcPath"];
    if (path.includes(".zprofile")) return "zprofile";
    if (path.includes(".zshenv")) return "zshenv";
    return "zshrc";
  }

  return (prefs["configFileType"] as string) || "zshrc";
}

function throwInspectionReadError(zshrcPath: string, inspection: { reason: string; message: string }): never {
  if (inspection.reason === "not_found") {
    throw new FileNotFoundError(zshrcPath);
  }
  if (inspection.reason === "permission_denied") {
    throw new PermissionError(zshrcPath, "read", inspection.message);
  }
  throw new ReadError(zshrcPath, new Error(inspection.message), inspection.message);
}

function throwInspectionWriteError(zshrcPath: string, inspection: { reason: string; message: string }): never {
  if (inspection.reason === "permission_denied") {
    throw new PermissionError(zshrcPath, "write", inspection.message);
  }
  throw new WriteError(zshrcPath, new Error(inspection.message), inspection.message);
}

/**
 * Reads the zshrc file with enhanced error handling and validation
 *
 * @returns Promise resolving to the file content
 * @throws {FileNotFoundError} When the file doesn't exist
 * @throws {PermissionError} When file access is denied
 * @throws {FileTooLargeError} When the file exceeds maximum size
 * @throws {ReadError} When file reading fails for other reasons
 */
export async function readZshrcFile(): Promise<string> {
  const zshrcPath = getZshrcPath();
  log.zsh.debug(`Reading zshrc file: ${zshrcPath}`);

  try {
    const inspection = await inspectFilePath(zshrcPath, "read");
    if (!inspection.ok) {
      log.zsh.error(`Cannot read zshrc path (${inspection.reason}): ${inspection.message}`);
      throwInspectionReadError(zshrcPath, inspection);
    }

    // Check file size before reading
    const stats = await stat(inspection.canonicalPath);
    log.zsh.debug(`File size: ${stats.size} bytes`);
    if (!validateFileSize(stats.size)) {
      log.zsh.error(`File too large: ${stats.size} bytes (max: ${FILE_CONSTANTS.MAX_FILE_SIZE})`);
      throw new FileTooLargeError(zshrcPath, stats.size, FILE_CONSTANTS.MAX_FILE_SIZE);
    }

    const fileContents = await readFile(inspection.canonicalPath, { encoding: "utf8" });
    log.zsh.info(`Successfully read zshrc file (${fileContents.length} chars)`);

    return fileContents;
  } catch (error) {
    // Re-throw our custom errors as-is
    if (
      error instanceof FileNotFoundError ||
      error instanceof PermissionError ||
      error instanceof FileTooLargeError ||
      error instanceof ReadError
    ) {
      throw error;
    }

    // Handle Node.js filesystem errors
    if (error instanceof Error) {
      const nodeError = error as Error & { code?: string };

      if (nodeError.code === "ENOENT") {
        throw new FileNotFoundError(zshrcPath);
      }

      if (nodeError.code === "EACCES" || nodeError.code === "EPERM") {
        throw new PermissionError(zshrcPath, "read");
      }

      // Generic read error
      throw new ReadError(zshrcPath, error);
    }

    // Fallback for unknown errors
    throw new ReadError(zshrcPath, new Error(ERROR_MESSAGES.READ_ERROR));
  }
}

/**
 * Diagnose access to the current zshrc path using the same containment and
 * symlink validation rules enforced by read/write operations.
 */
export async function checkZshrcAccess(): Promise<{
  path: string;
  exists: boolean;
  readable: boolean;
  writable: boolean;
  reason?: string;
}> {
  const zshrcPath = getZshrcPath();
  const [readCheck, writeCheck] = await Promise.all([
    inspectFilePath(zshrcPath, "read"),
    inspectFilePath(zshrcPath, "write"),
  ]);

  if (readCheck.ok) {
    return {
      path: zshrcPath,
      exists: true,
      readable: true,
      writable: writeCheck.ok,
      ...(!writeCheck.ok ? { reason: writeCheck.message } : {}),
    };
  }

  // Missing file inside home: report exists=false, writable=writeCheck.ok
  if (readCheck.reason === "not_found") {
    return {
      path: zshrcPath,
      exists: false,
      readable: writeCheck.ok, // Once created, it will be readable by owner
      writable: writeCheck.ok,
      ...(!writeCheck.ok ? { reason: writeCheck.message } : {}),
    };
  }

  // Permission denied on an existing file inside home
  if (readCheck.reason === "permission_denied") {
    return {
      path: zshrcPath,
      exists: true,
      readable: false,
      writable: writeCheck.ok,
      reason: readCheck.message,
    };
  }

  // Broken symlink, outside-home target, directory, or invalid path
  return {
    path: zshrcPath,
    exists: false,
    readable: false,
    writable: false,
    reason: readCheck.message,
  };
}

/**
 * Reads the zshrc file without truncation (for edit/write flows)
 */
export async function readZshrcFileRaw(): Promise<string> {
  const zshrcPath = getZshrcPath();

  try {
    const inspection = await inspectFilePath(zshrcPath, "read");
    if (!inspection.ok) {
      throwInspectionReadError(zshrcPath, inspection);
    }

    // Still guard against extremely large files before reading
    const stats = await stat(inspection.canonicalPath);
    if (!validateFileSize(stats.size)) {
      throw new FileTooLargeError(zshrcPath, stats.size, FILE_CONSTANTS.MAX_FILE_SIZE);
    }

    return await readFile(inspection.canonicalPath, { encoding: "utf8" });
  } catch (error) {
    if (
      error instanceof FileNotFoundError ||
      error instanceof PermissionError ||
      error instanceof FileTooLargeError ||
      error instanceof ReadError
    ) {
      throw error;
    }

    if (error instanceof Error) {
      const nodeError = error as Error & { code?: string };
      if (nodeError.code === "ENOENT") {
        throw new FileNotFoundError(zshrcPath);
      }
      if (nodeError.code === "EACCES" || nodeError.code === "EPERM") {
        throw new PermissionError(zshrcPath, "read");
      }
      throw new ReadError(zshrcPath, error);
    }
    throw new ReadError(zshrcPath, new Error(ERROR_MESSAGES.READ_ERROR));
  }
}

/**
 * Stages `content` into an exclusively created temp file (`"wx"`) beside
 * `targetPath` with exact permissions (`fchmod`) and returns its path.
 * Cleans up the owned temp file on error before rethrowing.
 */
async function stageExclusiveTempFile(targetPath: string, content: string | Buffer, mode: number): Promise<string> {
  const suffix = randomBytes(8).toString("hex");
  const tmpPath = `${targetPath}.tmp-${Date.now()}-${suffix}`;
  let tmpCreated = false;

  try {
    log.zsh.debug(`Writing to temp file: ${tmpPath}`);
    const handle = await open(tmpPath, "wx", mode);
    tmpCreated = true;
    try {
      if (typeof content === "string") {
        await handle.writeFile(content, { encoding: "utf8" });
      } else {
        await handle.writeFile(content);
      }
      if (typeof handle.chmod === "function") {
        await handle.chmod(mode);
      }
    } finally {
      await handle.close();
    }
    return tmpPath;
  } catch (error) {
    if (tmpCreated) {
      // Remove only the exclusive temp file created above (never a user file)
      await unlink(tmpPath).catch(() => {});
    }
    throw error;
  }
}

/**
 * Stages an existing file byte-for-byte into an exclusive `0600` temp file via
 * OS-level `copyFile(..., COPYFILE_EXCL)` (no unbounded RAM load).
 */
async function stageFileCopyExclusive(sourcePath: string, targetPath: string, mode: number): Promise<string> {
  const suffix = randomBytes(8).toString("hex");
  const tmpPath = `${targetPath}.tmp-${Date.now()}-${suffix}`;
  let tmpCreated = false;

  try {
    await copyFile(sourcePath, tmpPath, constants.COPYFILE_EXCL);
    tmpCreated = true;
    await chmod(tmpPath, mode);
    return tmpPath;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (tmpCreated || (code !== "EEXIST" && code !== "ENOENT")) {
      // Remove only the exclusive temp file if it was created by copyFile
      await unlink(tmpPath).catch(() => {});
    }
    throw error;
  }
}

const pathWriteLocks = new Map<string, Promise<void>>();

/**
 * Serializes in-process writes and restores targeting the same canonical path
 * so concurrent guarded saves with the same `expectedRevision` never both pass
 * `verifyExpectedRevision` before either renames into place.
 */
async function withPathWriteLock<T>(canonicalPath: string, task: () => Promise<T>): Promise<T> {
  const previous = pathWriteLocks.get(canonicalPath) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current);
  pathWriteLocks.set(canonicalPath, chained);

  await previous;
  try {
    return await task();
  } finally {
    release();
    if (pathWriteLocks.get(canonicalPath) === chained) {
      pathWriteLocks.delete(canonicalPath);
    }
  }
}

async function verifyExpectedRevision(filePath: string, expectedRevision: string, displayPath: string): Promise<void> {
  let liveContent: string | null = null;
  try {
    liveContent = await readFile(filePath, { encoding: "utf8" });
  } catch (readErr) {
    if ((readErr as NodeJS.ErrnoException)?.code !== "ENOENT") {
      throw readErr;
    }
  }
  const liveRevision = liveContent === null ? null : createHash("sha256").update(liveContent, "utf8").digest("hex");
  if (liveRevision !== expectedRevision) {
    const msg = "Your zshrc file changed on disk while saving — go back, refresh, and try again";
    throw new WriteError(displayPath, new Error(msg), msg);
  }
}

/**
 * Atomically writes `content` (UTF-8 string or raw bytes) to `targetPath` via
 * an exclusively opened temp file (`"wx"`), preserving exact permissions via
 * `fchmod` and cleaning up our owned temp file if writing, revision check, or
 * renaming fails.
 */
async function atomicWriteFile(
  targetPath: string,
  content: string | Buffer,
  mode: number,
  expectedRevision?: string,
  displayPath?: string,
): Promise<void> {
  const tmpPath = await stageExclusiveTempFile(targetPath, content, mode);
  try {
    if (expectedRevision !== undefined) {
      await verifyExpectedRevision(targetPath, expectedRevision, displayPath ?? targetPath);
    }
    await rename(tmpPath, targetPath);
  } catch (error) {
    // Remove only the exclusive temp file created above (never a user file)
    await unlink(tmpPath).catch(() => {});
    throw error;
  }
}

function toBuffer(data: string | Buffer): Buffer {
  return Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
}

/**
 * Creates a byte-exact backup of the zshrc file before making changes.
 * The backup is stored as `{filePath}.bak` with private permissions (`0600`)
 * via an atomic write, and refuses symlinked, directory, or outside-home backup paths.
 *
 * @param filePath Validated canonical path to the file to backup
 * @returns Promise resolving to the backup path, or null if file doesn't exist
 */
async function createBackup(filePath: string): Promise<string | null> {
  let existingBytes: Buffer;
  try {
    const raw = await readFile(filePath);
    existingBytes = toBuffer(raw);
  } catch (error) {
    // Only ignore ENOENT (file doesn't exist yet), rethrow other errors
    if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }

  const backupPath = `${filePath}${BACKUP_EXTENSION}`;
  const backupInspection = await inspectBackupPath(backupPath);
  if (!backupInspection.ok) {
    throw new WriteError(backupPath, new Error(backupInspection.message), backupInspection.message);
  }

  await atomicWriteFile(backupInspection.canonicalPath, existingBytes, 0o600);
  return backupInspection.canonicalPath;
}

/**
 * Gets the synchronous (un-resolved) backup path for the current zshrc.
 * Prefer `resolveBackupPath()` for filesystem operations so symlinks resolve
 * consistently with `writeZshrcFile()`.
 *
 * @returns The backup file path
 */
export function getBackupPath(): string {
  return `${getZshrcPath()}${BACKUP_EXTENSION}`;
}

/**
 * Resolves and validates the canonical backup path for the current zshrc,
 * following symlinks identically to `writeZshrcFile()` and failing closed on
 * broken symlinks or paths outside the home directory.
 */
export async function resolveBackupPath(): Promise<string> {
  const zshrcPath = getZshrcPath();
  const inspection = await inspectFilePath(zshrcPath, "backup-lookup");
  if (!inspection.ok) {
    throwInspectionWriteError(zshrcPath, inspection);
  }
  return `${inspection.canonicalPath}${BACKUP_EXTENSION}`;
}

async function confirmContentWarningsIfNeeded(
  content: string,
  zshrcPath: string,
  options?: { title?: string; primaryActionTitle?: string; actionLabel?: string },
): Promise<boolean> {
  const contentValidation = validateZshrcContent(content);
  if (!contentValidation.isValid) {
    log.zsh.warn(`Content validation warnings: ${contentValidation.errors.join("; ")}`);
    const confirmed = await confirmAlert({
      title: options?.title ?? "Potential Issues Found",
      message: contentValidation.errors.join("\n"),
      primaryAction: {
        title: options?.primaryActionTitle ?? "Save Anyway",
        style: Alert.ActionStyle.Destructive,
      },
      dismissAction: {
        title: "Cancel",
      },
    });
    if (!confirmed) {
      log.zsh.info(`${options?.actionLabel ?? "Save"} cancelled by user after validation warnings`);
      throw new SaveCancelledError(zshrcPath);
    }
    return true;
  }
  return false;
}

function isSameBackupSnapshot(
  before: { ino?: number; dev?: number; size: number; mtimeMs?: number },
  after: { ino?: number; dev?: number; size: number; mtimeMs?: number },
): boolean {
  if (before.size !== after.size) return false;
  if (before.ino !== undefined && after.ino !== undefined && before.ino !== after.ino) return false;
  if (before.dev !== undefined && after.dev !== undefined && before.dev !== after.dev) return false;
  if (before.mtimeMs !== undefined && after.mtimeMs !== undefined && before.mtimeMs !== after.mtimeMs) return false;
  return true;
}

/**
 * Restores the zshrc file from its backup non-destructively and transactionally:
 * 1. Validates canonical target and regular non-symlink backup inside `$HOME` (<= max size).
 *    If `expectedBackupPath` is passed, aborts if the config symlink was retargeted.
 * 2. Reads raw backup bytes and runs content warnings before mutating anything on disk.
 * 3. Pre-stages BOTH the restored live file AND a disk-backed byte-exact copy of the
 *    previous live file (`copyFile` with `COPYFILE_EXCL`, zero unbounded RAM) into
 *    exclusive temp files BEFORE replacing either target — so any staging or `ENOSPC`
 *    failure leaves both live and `.bak` untouched.
 * 4. Re-verifies target canonical path and backup identity (`ino`/`size`/`mtimeMs`)
 *    before committing both atomic renames, preventing loss of a newer `.bak`.
 * 5. Records the previous UTF-8 live content in History when within size limits.
 */
export async function restoreFromBackup(options?: RestoreBackupOptions): Promise<RestoreBackupResult> {
  const zshrcPath = getZshrcPath();

  const initialTarget = await inspectFilePath(zshrcPath, "write");
  if (!initialTarget.ok) {
    throwInspectionWriteError(zshrcPath, initialTarget);
  }

  const candidateBackupPath = `${initialTarget.canonicalPath}${BACKUP_EXTENSION}`;
  const initialBackup = await inspectBackupPath(candidateBackupPath);
  if (!initialBackup.ok) {
    throw new WriteError(candidateBackupPath, new Error(initialBackup.message), initialBackup.message);
  }
  if (options?.expectedBackupPath && initialBackup.canonicalPath !== options.expectedBackupPath) {
    const msg = `Backup target changed (expected "${options.expectedBackupPath}", resolved "${initialBackup.canonicalPath}"); aborting restore.`;
    throw new WriteError(zshrcPath, new Error(msg), msg);
  }
  if (!initialBackup.exists) {
    throw new Error("No backup file found");
  }
  if (!validateFileSize(initialBackup.stat.size)) {
    throw new FileTooLargeError(
      initialBackup.canonicalPath,
      initialBackup.stat.size,
      FILE_CONSTANTS.MAX_FILE_SIZE,
      `Backup file "${initialBackup.canonicalPath}" is too large to restore (${initialBackup.stat.size} bytes, max ${FILE_CONSTANTS.MAX_FILE_SIZE}).`,
    );
  }

  let backupBytes: Buffer;
  try {
    await access(initialBackup.canonicalPath, constants.R_OK);
    backupBytes = toBuffer(await readFile(initialBackup.canonicalPath));
  } catch (error) {
    if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error("No backup file found");
    }
    throw error;
  }

  if (!validateFileSize(backupBytes.length)) {
    throw new FileTooLargeError(
      initialBackup.canonicalPath,
      backupBytes.length,
      FILE_CONSTANTS.MAX_FILE_SIZE,
      `Backup file "${initialBackup.canonicalPath}" is too large to restore (${backupBytes.length} bytes, max ${FILE_CONSTANTS.MAX_FILE_SIZE}).`,
    );
  }

  const backupText = backupBytes.toString("utf8");
  await confirmContentWarningsIfNeeded(backupText, zshrcPath, {
    title: "Potential Issues in Backup",
    primaryActionTitle: "Restore Anyway",
    actionLabel: "Restore",
  });

  const effectivePath = initialTarget.canonicalPath;
  const backupPath = initialBackup.canonicalPath;

  // Inspect existing live file metadata without loading an unbounded file into memory.
  let hasLiveFile = false;
  let liveFileSize = 0;
  let initialLiveStat: { ino?: number; dev?: number; size: number; mtimeMs?: number } | null = null;
  let targetMode = 0o600;
  try {
    const st = await stat(effectivePath);
    hasLiveFile = true;
    liveFileSize = st.size ?? 0;
    initialLiveStat = {
      size: liveFileSize,
      ...(st.ino !== undefined ? { ino: st.ino } : {}),
      ...(st.dev !== undefined ? { dev: st.dev } : {}),
      ...(st.mtimeMs !== undefined ? { mtimeMs: st.mtimeMs } : {}),
    };
    if (st?.mode !== undefined) {
      targetMode = st.mode & 0o777;
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code !== "ENOENT") {
      if (code === "EACCES" || code === "EPERM") {
        throw new PermissionError(zshrcPath, "read");
      }
      throw new ReadError(zshrcPath, error instanceof Error ? error : new Error(ERROR_MESSAGES.READ_ERROR));
    }
  }

  // Only read bounded live content into memory for History (and verify lossless UTF-8
  // round-trip so Undo can never corrupt non-UTF-8 configs).
  let liveTextForHistory: string | null = null;
  let liveTooLargeForHistory = false;
  let liveNotUtf8ForHistory = false;
  if (hasLiveFile) {
    if (validateFileSize(liveFileSize)) {
      try {
        const liveBytes = toBuffer(await readFile(effectivePath));
        if (validateFileSize(liveBytes.length)) {
          const decoded = liveBytes.toString("utf8");
          if (Buffer.from(decoded, "utf8").equals(liveBytes)) {
            liveTextForHistory = decoded;
          } else {
            liveNotUtf8ForHistory = true;
          }
        } else {
          liveTooLargeForHistory = true;
        }
      } catch (error) {
        const code = (error as NodeJS.ErrnoException | undefined)?.code;
        if (code === "ENOENT") {
          const msg = "Config file was removed while preparing restore; aborting restore.";
          throw new WriteError(zshrcPath, new Error(msg), msg);
        } else if (code === "EACCES" || code === "EPERM") {
          throw new PermissionError(zshrcPath, "read");
        } else {
          throw new ReadError(zshrcPath, error instanceof Error ? error : new Error(ERROR_MESSAGES.READ_ERROR));
        }
      }
    } else {
      liveTooLargeForHistory = true;
    }
  }

  // Stage BOTH temp files on disk BEFORE renaming either target so any ENOSPC / EPERM
  // failure leaves both the live config AND `.bak` completely untouched.
  let liveTmpPath: string | null = null;
  let bakTmpPath: string | null = null;
  try {
    liveTmpPath = await stageExclusiveTempFile(effectivePath, backupBytes, targetMode);
    if (hasLiveFile) {
      bakTmpPath = await stageFileCopyExclusive(effectivePath, backupPath, 0o600);
    }

    // Re-verify canonical target and backup identity right before committing (TOCTOU guard)
    const recheckedTarget = await inspectFilePath(zshrcPath, "write");
    if (!recheckedTarget.ok) {
      throwInspectionWriteError(zshrcPath, recheckedTarget);
    }
    if (recheckedTarget.canonicalPath !== effectivePath) {
      const msg = "Config file target changed while awaiting confirmation; aborting restore.";
      throw new WriteError(zshrcPath, new Error(msg), msg);
    }

    const recheckedBackup = await inspectBackupPath(backupPath);
    if (!recheckedBackup.ok) {
      throw new WriteError(backupPath, new Error(recheckedBackup.message), recheckedBackup.message);
    }
    if (!recheckedBackup.exists || !isSameBackupSnapshot(initialBackup.stat, recheckedBackup.stat)) {
      const msg = "Backup file changed while awaiting confirmation; aborting restore to preserve the newer backup.";
      throw new WriteError(backupPath, new Error(msg), msg);
    }

    // Re-verify live config existence & identity right before replacing it so a
    // concurrently created or modified live config is never silently overwritten.
    try {
      const currentLiveStat = await stat(effectivePath);
      if (!hasLiveFile || !initialLiveStat) {
        const msg = "Config file was created while preparing restore; aborting to avoid overwriting it.";
        throw new WriteError(zshrcPath, new Error(msg), msg);
      }
      if (
        !isSameBackupSnapshot(initialLiveStat, {
          size: currentLiveStat.size ?? 0,
          ...(currentLiveStat.ino !== undefined ? { ino: currentLiveStat.ino } : {}),
          ...(currentLiveStat.dev !== undefined ? { dev: currentLiveStat.dev } : {}),
          ...(currentLiveStat.mtimeMs !== undefined ? { mtimeMs: currentLiveStat.mtimeMs } : {}),
        })
      ) {
        const msg = "Config file changed while preparing restore; aborting to avoid overwriting newer edits.";
        throw new WriteError(zshrcPath, new Error(msg), msg);
      }
    } catch (liveCheckError) {
      if (liveCheckError instanceof WriteError) {
        throw liveCheckError;
      }
      const code = (liveCheckError as NodeJS.ErrnoException | undefined)?.code;
      if (code === "ENOENT") {
        if (hasLiveFile) {
          const msg = "Config file was removed while preparing restore; aborting restore.";
          throw new WriteError(zshrcPath, new Error(msg), msg);
        }
      } else {
        throw liveCheckError;
      }
    }

    // Commit live target first
    await rename(liveTmpPath, effectivePath);
    liveTmpPath = null;
  } catch (error) {
    if (liveTmpPath) await unlink(liveTmpPath).catch(() => {});
    if (bakTmpPath) await unlink(bakTmpPath).catch(() => {});
    if (error instanceof PermissionError || error instanceof WriteError || error instanceof ReadError) {
      throw error;
    }
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === "EACCES" || code === "EPERM") {
      throw new PermissionError(zshrcPath, "write");
    }
    throw new WriteError(zshrcPath, error instanceof Error ? error : new Error("Failed to restore backup"));
  }

  if (!hasLiveFile) {
    return {
      backupPath,
      hadPreviousConfig: false,
      backupRotated: false,
      historySaved: false,
      liveTooLargeForHistory: false,
    };
  }

  // Re-verify `.bak` identity before rotating so a newer `.bak` created between the
  // two renames is never overwritten; preserve `bakTmpPath` as a recovery copy on mismatch.
  let backupRotated = false;
  let preservedRecoveryPath: string | undefined;
  if (bakTmpPath) {
    const stagedBakPath = bakTmpPath;
    try {
      const postCommitBackup = await inspectBackupPath(backupPath);
      if (
        postCommitBackup.ok &&
        postCommitBackup.exists &&
        isSameBackupSnapshot(initialBackup.stat, postCommitBackup.stat)
      ) {
        await rename(stagedBakPath, backupPath);
        bakTmpPath = null;
        backupRotated = true;
      } else {
        preservedRecoveryPath = stagedBakPath;
        log.zsh.warn(
          `Skipped overwriting changed .bak after restore; previous live config preserved at ${stagedBakPath}`,
        );
      }
    } catch (error) {
      preservedRecoveryPath = stagedBakPath;
      log.zsh.error(
        `Failed to commit staged previous live config into .bak after restore; preserved at ${stagedBakPath}`,
        error,
      );
    }
  }

  // Save previous UTF-8 live content to History (never throw after commit succeeded)
  let historySaved = false;
  if (liveTextForHistory !== null) {
    try {
      const { saveToHistory } = await import("./history");
      historySaved = await saveToHistory("Restore from backup", liveTextForHistory);
    } catch (error) {
      log.zsh.error("Failed to save pre-restore config to History", error);
      historySaved = false;
    }
  }

  return {
    backupPath,
    hadPreviousConfig: true,
    backupRotated,
    historySaved,
    liveTooLargeForHistory,
    ...(liveNotUtf8ForHistory ? { liveNotUtf8ForHistory } : {}),
    ...(preservedRecoveryPath ? { preservedRecoveryPath } : {}),
  };
}

/**
 * Information about a backup file
 */
export interface BackupInfo {
  /** Whether backup exists */
  exists: boolean;
  /** Backup file path */
  path: string;
  /** File size in bytes */
  size: number;
  /** Last modified timestamp */
  modifiedAt: Date | null;
  /** Human-readable size */
  sizeFormatted: string;
  /** Actionable error reason when the config or backup path cannot be accessed */
  error?: string;
}

/**
 * Gets information about the backup file
 *
 * @returns Promise resolving to backup info
 */
export async function getBackupInfo(): Promise<BackupInfo> {
  const zshrcPath = getZshrcPath();
  const fallbackPath = getBackupPath();

  const targetInspection = await inspectFilePath(zshrcPath, "backup-lookup");
  if (!targetInspection.ok) {
    return {
      exists: false,
      path: fallbackPath,
      size: 0,
      modifiedAt: null,
      sizeFormatted: "0 B",
      error: targetInspection.message,
    };
  }

  const candidateBackupPath = `${targetInspection.canonicalPath}${BACKUP_EXTENSION}`;
  const backupInspection = await inspectBackupPath(candidateBackupPath);
  if (!backupInspection.ok) {
    return {
      exists: false,
      path: candidateBackupPath,
      size: 0,
      modifiedAt: null,
      sizeFormatted: "0 B",
      error: backupInspection.message,
    };
  }

  if (!backupInspection.exists) {
    return {
      exists: false,
      path: backupInspection.canonicalPath,
      size: 0,
      modifiedAt: null,
      sizeFormatted: "0 B",
    };
  }

  const size = backupInspection.stat.size;
  let sizeFormatted: string;
  if (size < 1024) {
    sizeFormatted = `${size} B`;
  } else if (size < 1024 * 1024) {
    sizeFormatted = `${(size / 1024).toFixed(1)} KB`;
  } else {
    sizeFormatted = `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  return {
    exists: true,
    path: backupInspection.canonicalPath,
    size,
    modifiedAt: backupInspection.stat.mtime,
    sizeFormatted,
  };
}

/**
 * Reads the backup file content (validating home containment, regular non-symlink
 * file type, and max file size).
 *
 * @returns Promise resolving to the backup content, or null if not found/unreadable
 */
export async function readBackupFile(): Promise<string | null> {
  try {
    const backupPath = await resolveBackupPath();
    const backupInspection = await inspectBackupPath(backupPath);
    if (!backupInspection.ok || !backupInspection.exists) {
      return null;
    }
    if (!validateFileSize(backupInspection.stat.size)) {
      return null;
    }
    await access(backupInspection.canonicalPath, constants.R_OK);
    return await readFile(backupInspection.canonicalPath, { encoding: "utf8" });
  } catch {
    return null;
  }
}

/**
 * Deletes the backup file by moving it to trash for safer deletion.
 * Refuses outside-home targets, broken config symlinks, symlinked `.bak` files,
 * and directories before invoking Trash.
 *
 * @returns Promise resolving when deletion is complete
 * @throws {Error} When backup does not exist or deletion fails
 */
export async function deleteBackup(): Promise<void> {
  const backupPath = await resolveBackupPath();
  const backupInspection = await inspectBackupPath(backupPath);
  if (!backupInspection.ok) {
    throw new WriteError(backupPath, new Error(backupInspection.message), backupInspection.message);
  }
  if (!backupInspection.exists) {
    throw new Error("No backup file found to delete");
  }

  const { trash } = await import("@raycast/api");

  try {
    await access(backupInspection.canonicalPath, constants.F_OK);
    await trash(backupInspection.canonicalPath);
  } catch (error) {
    if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error("No backup file found to delete");
    }
    throw error;
  }
}

/** Optional guards for `writeZshrcFile` */
export interface WriteZshrcOptions {
  /**
   * Expected SHA-256 content revision of the file before writing. Rechecked
   * right before creating the backup and renaming so external edits made while
   * awaiting a confirmation dialog abort cleanly without overwriting disk.
   */
  expectedRevision?: string | undefined;
}

/**
 * Writes content to the zshrc file with enhanced error handling and validation.
 * Creates a backup of the existing file before writing.
 *
 * @param content The content to write to the file
 * @param options Optional write guards (such as `expectedRevision`)
 * @returns Promise resolving when the write operation completes
 * @throws {PermissionError} When file write access is denied
 * @throws {WriteError} When file writing fails for other reasons
 */
export async function writeZshrcFile(content: string, options?: WriteZshrcOptions): Promise<void> {
  const zshrcPath = getZshrcPath();
  log.zsh.info(`Writing to zshrc file: ${zshrcPath} (${content.length} chars)`);

  try {
    // Resolve and validate once upfront (allows first-time creation, refuses broken symlinks & outside-home targets)
    const initialTarget = await inspectFilePath(zshrcPath, "write");
    if (!initialTarget.ok) {
      log.zsh.error(`Invalid or unwritable path (${initialTarget.reason}): ${initialTarget.message}`);
      throwInspectionWriteError(zshrcPath, initialTarget);
    }

    // Basic content validation
    if (typeof content !== "string") {
      log.zsh.error("Content is not a string");
      throw new Error("Content must be a string");
    }

    // Warn about suspicious patterns, but let the user decide. These checks are
    // heuristics, not a security boundary, and they run against the whole file —
    // including pre-existing lines the user never touched — so blocking here can
    // permanently prevent saving.
    const showedPrompt = await confirmContentWarningsIfNeeded(content, zshrcPath);

    // Re-verify canonical target after user dialog (TOCTOU guard)
    let effectivePath = initialTarget.canonicalPath;
    if (showedPrompt) {
      const rechecked = await inspectFilePath(zshrcPath, "write");
      if (!rechecked.ok) {
        throwInspectionWriteError(zshrcPath, rechecked);
      }
      if (rechecked.canonicalPath !== initialTarget.canonicalPath) {
        const msg = "Config file target changed while awaiting confirmation; aborting write.";
        throw new WriteError(zshrcPath, new Error(msg), msg);
      }
      effectivePath = rechecked.canonicalPath;
    }

    // Serialize verification, backup, and atomic rename per canonical path so
    // two concurrent saves with the same `expectedRevision` never both pass
    // verification and silently discard one update.
    await withPathWriteLock(effectivePath, async () => {
      // Recheck expected content revision right before backup (so `.bak` is never
      // clobbered on a stale write) AND again inside `atomicWriteFile` right
      // before the final rename (closing the post-backup TOCTOU window).
      if (options?.expectedRevision !== undefined) {
        await verifyExpectedRevision(effectivePath, options.expectedRevision, zshrcPath);
      }

      // Create byte-exact backup of existing file before writing
      log.zsh.debug("Creating backup before write");
      await createBackup(effectivePath);

      // Determine target mode (preserve if file exists on effective path)
      let targetMode = 0o600;
      try {
        const st = await stat(effectivePath);
        if (st?.mode !== undefined) {
          targetMode = st.mode & 0o777;
        }
      } catch {
        // file may not exist yet; keep default
      }

      // Exclusive atomic write on the effective path with pre-rename revision guard and cleanup on failure
      await atomicWriteFile(effectivePath, content, targetMode, options?.expectedRevision, zshrcPath);
    });
    log.zsh.info(`Successfully wrote zshrc file: ${effectivePath}`);
  } catch (error) {
    // Re-throw our custom errors as-is; cancellation is a user decision, not a failure
    if (error instanceof SaveCancelledError) {
      throw error;
    }
    log.zsh.error("Write failed", error);
    if (error instanceof PermissionError || error instanceof WriteError) {
      throw error;
    }

    // Handle Node.js filesystem errors
    if (error instanceof Error) {
      const nodeError = error as Error & { code?: string };
      if (nodeError.code === "EACCES" || nodeError.code === "EPERM") {
        throw new PermissionError(zshrcPath, "write");
      }
      // Generic write error
      throw new WriteError(zshrcPath, error);
    }

    // Fallback for unknown errors
    throw new WriteError(zshrcPath);
  }
}
