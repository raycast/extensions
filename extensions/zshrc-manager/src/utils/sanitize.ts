/**
 * Content sanitization utilities
 *
 * Provides functions to sanitize and validate content to prevent
 * injection attacks and ensure safe rendering.
 */

import { resolve, normalize, dirname, basename, join, relative, isAbsolute, sep } from "node:path";
import { access, lstat, realpath, stat } from "node:fs/promises";
import { constants, type Stats } from "node:fs";
import { homedir } from "node:os";
import { FILE_CONSTANTS } from "../constants";

export type PathValidationFailureReason =
  | "unsafe_input"
  | "outside_home"
  | "outside_home_target"
  | "not_found"
  | "broken_symlink"
  | "is_directory"
  | "not_regular_file"
  | "symlink_backup"
  | "permission_denied"
  | "error";

export type PathInspectionResult =
  | {
      ok: true;
      resolvedPath: string;
      canonicalPath: string;
      exists: boolean;
      isSymlink: boolean;
    }
  | {
      ok: false;
      reason: PathValidationFailureReason;
      message: string;
      code?: string;
      resolvedTarget?: string;
    };

export type BackupPathInspectionResult =
  | {
      ok: true;
      exists: false;
      canonicalPath: string;
    }
  | {
      ok: true;
      exists: true;
      canonicalPath: string;
      stat: Stats;
    }
  | {
      ok: false;
      reason: PathValidationFailureReason;
      message: string;
      code?: string;
    };

/**
 * Component-aware containment check: returns true only when `candidatePath` is
 * strictly inside `rootDir` (never a sibling sharing a textual prefix like
 * `/Users/alice2` vs `/Users/alice`, while still allowing directory names that
 * merely start with two dots such as `$HOME/..dotfiles`).
 */
function isWithinDirectory(candidatePath: string, rootDir: string): boolean {
  const rel = relative(rootDir, candidatePath);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * Resolves the user's home directory both lexically and canonically (following
 * platform symlinks such as `/var` -> `/private/var` on macOS).
 */
async function resolveHomeRoots(): Promise<{ lexicalHome: string; canonicalHome: string }> {
  const rawHome = process.env["HOME"] || process.env["USERPROFILE"] || homedir();
  const lexicalHome = resolve(normalize(rawHome));
  let canonicalHome = lexicalHome;
  try {
    canonicalHome = await realpath(lexicalHome);
  } catch {
    // Keep lexical home if canonical resolution is unavailable
  }
  return { lexicalHome, canonicalHome };
}

function hasUnsafePathInput(filePath: string): boolean {
  if (!filePath || filePath.trim() === "") return true;
  if (filePath.includes("\0")) return true;
  if (filePath.split(/[\\/]/).includes("..")) return true;
  if (filePath.startsWith("~") || filePath.includes("~/")) return true;
  return false;
}

function getErrnoCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | undefined)?.code;
}

function isWithinOrEqualDirectory(candidatePath: string, rootDir: string): boolean {
  return candidatePath === rootDir || isWithinDirectory(candidatePath, rootDir);
}

/**
 * Inspects a config file path for `"read"`, `"write"`, or `"backup-lookup"`
 * access and returns either the validated canonical path or a structured,
 * actionable failure reason.
 *
 * Security model (deliberate read/write asymmetry):
 * - Every mode rejects traversal, null bytes, unexpanded `~`, and direct paths
 *   lexically outside `$HOME` (such as `/etc/passwd` or sibling `/Users/alice2`).
 * - `"read"`: requires a readable regular file (never a broken symlink or
 *   directory), and allows in-home file or parent symlinks whose canonical target
 *   lives outside `$HOME` (e.g. Nix `home-manager` `/nix/store/...` or dotfiles
 *   on `/Volumes/...`) so those users retain read-only viewing, search, and
 *   Health Check.
 * - `"write"` and `"backup-lookup"`: strictly require the canonical target (or
 *   canonical parent directory for first-time creation) to remain inside `$HOME`,
 *   preventing edits, `.bak` files, or Trash calls outside the user's home.
 */
export async function inspectFilePath(
  filePath: string,
  mode: "read" | "write" | "backup-lookup",
): Promise<PathInspectionResult> {
  if (hasUnsafePathInput(filePath)) {
    return { ok: false, reason: "unsafe_input", message: "Invalid file path" };
  }

  const resolvedPath = resolve(normalize(filePath));
  const { lexicalHome, canonicalHome } = await resolveHomeRoots();

  if (!isWithinDirectory(resolvedPath, lexicalHome) && !isWithinDirectory(resolvedPath, canonicalHome)) {
    return {
      ok: false,
      reason: "outside_home",
      message: `Path "${resolvedPath}" is outside your home directory. Zshrc Manager only accesses config files inside your home directory.`,
    };
  }

  let entryStat: Stats | null = null;
  try {
    entryStat = await lstat(resolvedPath);
  } catch (error) {
    const code = getErrnoCode(error);
    if (code === "EACCES" || code === "EPERM") {
      return {
        ok: false,
        reason: "permission_denied",
        code,
        message: `Permission denied accessing "${resolvedPath}".`,
      };
    }
    if (code === "ENOTDIR") {
      return {
        ok: false,
        reason: "error",
        code,
        message: `Parent path of "${resolvedPath}" is not a directory.`,
      };
    }
    if (code !== "ENOENT") {
      return {
        ok: false,
        reason: "error",
        ...(code ? { code } : {}),
        message: error instanceof Error ? error.message : "Failed to inspect file path",
      };
    }
  }

  if (entryStat === null) {
    const parentDir = dirname(resolvedPath);
    let canonicalParent: string;
    try {
      canonicalParent = await realpath(parentDir);
      const parentStat = await stat(canonicalParent);
      if (!parentStat.isDirectory()) {
        return {
          ok: false,
          reason: "error",
          code: "ENOTDIR",
          message: `Parent path "${canonicalParent}" is not a directory.`,
        };
      }
    } catch (error) {
      const code = getErrnoCode(error);
      if (code === "EACCES" || code === "EPERM") {
        return {
          ok: false,
          reason: "permission_denied",
          code,
          message: `Permission denied accessing parent directory "${parentDir}".`,
        };
      }
      return {
        ok: false,
        reason: "not_found",
        code: code ?? "ENOENT",
        message: `File not found: "${resolvedPath}"`,
      };
    }

    if (mode === "read") {
      return {
        ok: false,
        reason: "not_found",
        code: "ENOENT",
        message: `File not found: "${resolvedPath}"`,
      };
    }

    if (!isWithinOrEqualDirectory(canonicalParent, canonicalHome)) {
      return {
        ok: false,
        reason: "outside_home_target",
        resolvedTarget: canonicalParent,
        message: `Read-only: this config is stored outside your home directory. Edit it at its source (target: ${canonicalParent}).`,
      };
    }

    const canonicalMissingPath = join(canonicalParent, basename(resolvedPath));

    if (mode === "write") {
      try {
        await access(canonicalParent, constants.W_OK);
      } catch (error) {
        const code = getErrnoCode(error);
        return {
          ok: false,
          reason: "permission_denied",
          ...(code ? { code } : {}),
          message: `Parent directory "${canonicalParent}" is not writable.`,
        };
      }
    }

    return {
      ok: true,
      resolvedPath,
      canonicalPath: canonicalMissingPath,
      exists: false,
      isSymlink: false,
    };
  }

  const isSymlink = typeof entryStat.isSymbolicLink === "function" && entryStat.isSymbolicLink();

  let canonicalPath: string;
  try {
    canonicalPath = await realpath(resolvedPath);
  } catch (error) {
    const code = getErrnoCode(error);
    if (isSymlink && (code === "ENOENT" || code === "ELOOP")) {
      return {
        ok: false,
        reason: "broken_symlink",
        code,
        message: `Broken symlink: "${resolvedPath}" points to a missing or unresolvable target. Fix or remove the symlink before continuing.`,
      };
    }
    if (code === "ENOENT") {
      return {
        ok: false,
        reason: "not_found",
        code,
        message: `File not found: "${resolvedPath}"`,
      };
    }
    if (code === "EACCES" || code === "EPERM") {
      return {
        ok: false,
        reason: "permission_denied",
        code,
        message: `Permission denied accessing "${resolvedPath}".`,
      };
    }
    return {
      ok: false,
      reason: "error",
      ...(code ? { code } : {}),
      message: error instanceof Error ? error.message : "Failed to resolve file path",
    };
  }

  if (mode !== "read" && !isWithinDirectory(canonicalPath, canonicalHome)) {
    return {
      ok: false,
      reason: "outside_home_target",
      resolvedTarget: canonicalPath,
      message: `Read-only: this config is stored outside your home directory. Edit it at its source (target: ${canonicalPath}).`,
    };
  }

  let targetStat: Stats;
  try {
    targetStat = await stat(canonicalPath);
  } catch (error) {
    const code = getErrnoCode(error);
    if (code === "ENOENT") {
      return {
        ok: false,
        reason: isSymlink ? "broken_symlink" : "not_found",
        code,
        message: isSymlink
          ? `Broken symlink: "${resolvedPath}" points to a missing target.`
          : `File not found: "${resolvedPath}"`,
      };
    }
    if (code === "EACCES" || code === "EPERM") {
      return {
        ok: false,
        reason: "permission_denied",
        code,
        message: `Permission denied accessing "${canonicalPath}".`,
      };
    }
    return {
      ok: false,
      reason: "error",
      ...(code ? { code } : {}),
      message: error instanceof Error ? error.message : "Failed to stat file path",
    };
  }

  if (targetStat.isDirectory()) {
    return {
      ok: false,
      reason: "is_directory",
      message: `Path "${resolvedPath}" is a directory, not a file.`,
    };
  }

  if (typeof targetStat.isFile === "function" && !targetStat.isFile()) {
    return {
      ok: false,
      reason: "not_regular_file",
      message: `Path "${resolvedPath}" is not a regular file.`,
    };
  }

  if (mode === "read") {
    try {
      await access(canonicalPath, constants.R_OK);
    } catch (error) {
      const code = getErrnoCode(error);
      return {
        ok: false,
        reason: "permission_denied",
        ...(code ? { code } : {}),
        message: `Permission denied reading "${canonicalPath}".`,
      };
    }
  } else if (mode === "write") {
    try {
      await access(canonicalPath, constants.R_OK | constants.W_OK);
    } catch (error) {
      const code = getErrnoCode(error);
      return {
        ok: false,
        reason: "permission_denied",
        ...(code ? { code } : {}),
        message: `Cannot write to "${canonicalPath}" (file is read-only or permission denied).`,
      };
    }
  }

  return {
    ok: true,
    resolvedPath,
    canonicalPath,
    exists: true,
    isSymlink,
  };
}

/**
 * Validates a `.bak` backup file path: enforces home containment, refuses
 * symlinked or directory backup paths, and returns the `lstat` metadata when
 * a regular backup file exists.
 */
export async function inspectBackupPath(backupPath: string): Promise<BackupPathInspectionResult> {
  if (hasUnsafePathInput(backupPath)) {
    return { ok: false, reason: "unsafe_input", message: "Invalid backup file path" };
  }

  const resolvedBackupPath = resolve(normalize(backupPath));
  const { lexicalHome, canonicalHome } = await resolveHomeRoots();

  if (!isWithinDirectory(resolvedBackupPath, lexicalHome) && !isWithinDirectory(resolvedBackupPath, canonicalHome)) {
    return {
      ok: false,
      reason: "outside_home",
      message: `Backup path "${resolvedBackupPath}" is outside your home directory.`,
    };
  }

  const parentDir = dirname(resolvedBackupPath);
  let canonicalParent: string;
  try {
    canonicalParent = await realpath(parentDir);
  } catch (error) {
    const code = getErrnoCode(error);
    if (code === "EACCES" || code === "EPERM") {
      return {
        ok: false,
        reason: "permission_denied",
        code,
        message: `Permission denied accessing backup directory "${parentDir}".`,
      };
    }
    return {
      ok: false,
      reason: "not_found",
      code: code ?? "ENOENT",
      message: `Backup directory not found: "${parentDir}".`,
    };
  }

  if (!isWithinOrEqualDirectory(canonicalParent, canonicalHome)) {
    return {
      ok: false,
      reason: "outside_home_target",
      message: `Backup directory "${canonicalParent}" resolves outside your home directory.`,
    };
  }

  const canonicalBackupPath = join(canonicalParent, basename(resolvedBackupPath));

  try {
    const lst = await lstat(canonicalBackupPath);
    if (typeof lst.isSymbolicLink === "function" && lst.isSymbolicLink()) {
      return {
        ok: false,
        reason: "symlink_backup",
        message: `Refusing to use symlinked backup path: "${canonicalBackupPath}"`,
      };
    }
    if (typeof lst.isDirectory === "function" && lst.isDirectory()) {
      return {
        ok: false,
        reason: "is_directory",
        message: `Backup path is a directory, not a regular file: "${canonicalBackupPath}"`,
      };
    }
    if (typeof lst.isFile === "function" && !lst.isFile()) {
      return {
        ok: false,
        reason: "not_regular_file",
        message: `Backup path is not a regular file: "${canonicalBackupPath}"`,
      };
    }

    const verifiedCanonicalPath = await realpath(canonicalBackupPath);
    if (!isWithinDirectory(verifiedCanonicalPath, canonicalHome)) {
      return {
        ok: false,
        reason: "outside_home_target",
        message: `Backup path "${verifiedCanonicalPath}" is outside your home directory.`,
      };
    }

    return {
      ok: true,
      exists: true,
      canonicalPath: verifiedCanonicalPath,
      stat: lst,
    };
  } catch (error) {
    const code = getErrnoCode(error);
    if (code === "ENOENT") {
      return {
        ok: true,
        exists: false,
        canonicalPath: canonicalBackupPath,
      };
    }
    if (code === "EACCES" || code === "EPERM") {
      return {
        ok: false,
        reason: "permission_denied",
        code,
        message: `Permission denied accessing backup file "${canonicalBackupPath}".`,
      };
    }
    return {
      ok: false,
      reason: "error",
      ...(code ? { code } : {}),
      message: error instanceof Error ? error.message : "Failed to inspect backup path",
    };
  }
}

/**
 * Validates file path to ensure it's safe to access
 *
 * Note: This function expects paths to be already expanded (e.g., ~ should be
 * expanded to the home directory before calling this function). Path expansion
 * is handled upstream in getZshrcPath().
 *
 * @param filePath The file path to validate (must be already expanded)
 * @returns True if the path is safe and points to a readable file inside home
 */
export async function validateFilePath(filePath: string): Promise<boolean> {
  const result = await inspectFilePath(filePath, "read");
  return result.ok;
}

/**
 * Validates file path for write operations.
 *
 * Ensures the path is safe, canonically inside the user's home directory,
 * refuses broken symlinks and directories, and verifies that either the target
 * file is readable/writable (if it exists) or its canonical parent directory is
 * writable inside home (to allow first-time file creation).
 */
export async function validateFilePathForWrite(filePath: string): Promise<boolean> {
  const result = await inspectFilePath(filePath, "write");
  return result.ok;
}

/**
 * Validates file size against maximum allowed size
 *
 * @param fileSize The file size in bytes to validate
 * @returns True if the file size is within acceptable limits (non-negative and under max)
 */
export function validateFileSize(fileSize: number): boolean {
  return fileSize >= 0 && fileSize <= FILE_CONSTANTS.MAX_FILE_SIZE;
}

/**
 * Suspicious patterns to detect in zshrc content.
 * These are heuristics and can be bypassed - they serve as a warning mechanism,
 * not a security boundary. The user's zshrc is already trusted code.
 */
const SUSPICIOUS_PATTERNS: Array<{ pattern: RegExp; message: string }> = [
  // Detect eval with remote code execution patterns (curl, wget, etc.)
  {
    pattern: /eval\s+.*\$\(\s*(?:curl|wget|fetch)/i,
    message: "Suspicious pattern: eval with remote code download",
  },
  // Detect dangerous recursive delete on root
  {
    pattern: /rm\s+(?:-[a-z]*r[a-z]*\s+)?(?:-[a-z]*f[a-z]*\s+)?\/(?:\s|$|;)/,
    message: "Dangerous command: recursive delete on root filesystem",
  },
  // Detect chmod 777 on sensitive paths
  {
    pattern: /chmod\s+777\s+(?:\/|~)/,
    message: "Suspicious pattern: overly permissive chmod on home or root",
  },
];

/**
 * Validates zshrc content for basic safety checks.
 *
 * Note: This is NOT a security boundary. The user's zshrc is already trusted code
 * that runs in their shell. These checks serve as helpful warnings for potentially
 * dangerous patterns that might indicate copy-paste errors or malicious code
 * injected from untrusted sources.
 *
 * @param content The zshrc content to validate
 * @returns Object containing validation result and any warnings found
 */
export function validateZshrcContent(content: string): {
  isValid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  // Check for extremely long lines (potential DoS or binary content)
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line && line.length > FILE_CONSTANTS.MAX_LINE_LENGTH) {
      errors.push(`Line ${i + 1} is too long (${line.length} characters)`);
    }
  }

  // Check for suspicious patterns using regex for more robust detection
  for (const { pattern, message } of SUSPICIOUS_PATTERNS) {
    if (pattern.test(content)) {
      errors.push(message);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
