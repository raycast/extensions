/**
 * Error types for the Brew extension.
 *
 * Provides granular error types for different failure scenarios:
 * - Network errors (transient, recoverable)
 * - Parse errors (corrupted data)
 * - Brew command errors (brew-specific failures)
 * - Brew lock errors (concurrent process detection)
 * - Cache errors (file system issues)
 */

/**
 * Base error class for all Brew extension errors.
 */
export class BrewError extends Error {
  readonly brewCause?: Error;

  constructor(message: string, options?: { cause?: Error }) {
    super(message);
    this.name = "BrewError";
    this.brewCause = options?.cause;
  }
}

/**
 * Network-related errors (HTTP failures, timeouts, etc.).
 * These are typically transient and recoverable.
 */
export class NetworkError extends BrewError {
  readonly statusCode?: number;
  readonly url?: string;

  constructor(message: string, options?: { cause?: Error; statusCode?: number; url?: string }) {
    super(message, { cause: options?.cause });
    this.name = "NetworkError";
    this.statusCode = options?.statusCode;
    this.url = options?.url;
  }
}

/**
 * Parse errors for corrupted or invalid data.
 */
export class ParseError extends BrewError {
  constructor(message: string, options?: { cause?: Error }) {
    super(message, options);
    this.name = "ParseError";
  }
}

/**
 * Brew command execution errors.
 */
export class BrewCommandError extends BrewError {
  readonly command?: string;
  readonly exitCode?: number;
  readonly stderr?: string;

  constructor(message: string, options?: { cause?: Error; command?: string; exitCode?: number; stderr?: string }) {
    super(message, { cause: options?.cause });
    this.name = "BrewCommandError";
    this.command = options?.command;
    this.exitCode = options?.exitCode;
    this.stderr = options?.stderr;
  }
}

/**
 * Error when brew executable is not found.
 */
export class BrewNotFoundError extends BrewError {
  readonly path?: string;

  constructor(message: string, options?: { cause?: Error; path?: string }) {
    super(message, { cause: options?.cause });
    this.name = "BrewNotFoundError";
    this.path = options?.path;
  }
}

/**
 * Cache-related errors (file system issues).
 */
export class CacheError extends BrewError {
  readonly path?: string;

  constructor(message: string, options?: { cause?: Error; path?: string }) {
    super(message, { cause: options?.cause });
    this.name = "CacheError";
    this.path = options?.path;
  }
}

/**
 * Error when another brew process is already running.
 * This is a recoverable error - the user can retry after the other process finishes.
 */
export class BrewLockError extends BrewError {
  readonly command?: string;

  constructor(message: string, options?: { cause?: Error; command?: string }) {
    super(message, { cause: options?.cause });
    this.name = "BrewLockError";
    this.command = options?.command;
  }
}

/**
 * Error when a download or operation times out.
 * This is a recoverable error - the user can retry.
 */
export class DownloadTimeoutError extends BrewError {
  readonly packageName?: string;
  readonly phase?: string;
  readonly timeoutMs?: number;
  readonly elapsedMs?: number;

  constructor(
    message: string,
    options?: {
      cause?: Error;
      packageName?: string;
      phase?: string;
      timeoutMs?: number;
      elapsedMs?: number;
    },
  ) {
    super(message, { cause: options?.cause });
    this.name = "DownloadTimeoutError";
    this.packageName = options?.packageName;
    this.phase = options?.phase;
    this.timeoutMs = options?.timeoutMs;
    this.elapsedMs = options?.elapsedMs;
  }
}

/**
 * Error when a brew process appears to be stale/stuck.
 * This happens when no progress is made for an extended period.
 */
export class StaleProcessError extends BrewError {
  readonly packageName?: string;
  readonly lastPhase?: string;
  readonly staleDurationMs?: number;

  constructor(
    message: string,
    options?: {
      cause?: Error;
      packageName?: string;
      lastPhase?: string;
      staleDurationMs?: number;
    },
  ) {
    super(message, { cause: options?.cause });
    this.name = "StaleProcessError";
    this.packageName = options?.packageName;
    this.lastPhase = options?.lastPhase;
    this.staleDurationMs = options?.staleDurationMs;
  }
}

/**
 * Error when a package is not found.
 */
export class PackageNotFoundError extends BrewError {
  readonly packageName?: string;
  readonly packageType?: "formula" | "cask";

  constructor(message: string, options?: { cause?: Error; packageName?: string; packageType?: "formula" | "cask" }) {
    super(message, { cause: options?.cause });
    this.name = "PackageNotFoundError";
    this.packageName = options?.packageName;
    this.packageType = options?.packageType;
  }
}

/**
 * Error when a package has been disabled/discontinued.
 * This is not recoverable - the package is no longer available.
 */
export class PackageDisabledError extends BrewError {
  readonly packageName?: string;
  readonly packageType?: "formula" | "cask";
  readonly disabledDate?: string;
  readonly reason?: string;

  constructor(
    message: string,
    options?: {
      cause?: Error;
      packageName?: string;
      packageType?: "formula" | "cask";
      disabledDate?: string;
      reason?: string;
    },
  ) {
    super(message, { cause: options?.cause });
    this.name = "PackageDisabledError";
    this.packageName = options?.packageName;
    this.packageType = options?.packageType;
    this.disabledDate = options?.disabledDate;
    this.reason = options?.reason;
  }
}

/**
 * Error when a package conflicts with another installed package.
 */
export class PackageConflictError extends BrewError {
  readonly packageName?: string;
  readonly conflictsWith?: string[];

  constructor(message: string, options?: { cause?: Error; packageName?: string; conflictsWith?: string[] }) {
    super(message, { cause: options?.cause });
    this.name = "PackageConflictError";
    this.packageName = options?.packageName;
    this.conflictsWith = options?.conflictsWith;
  }
}

/**
 * Error when a package requires a specific macOS version.
 */
export class UnsupportedMacOSError extends BrewError {
  readonly packageName?: string;
  readonly requiredVersion?: string;
  readonly currentVersion?: string;

  constructor(
    message: string,
    options?: { cause?: Error; packageName?: string; requiredVersion?: string; currentVersion?: string },
  ) {
    super(message, { cause: options?.cause });
    this.name = "UnsupportedMacOSError";
    this.packageName = options?.packageName;
    this.requiredVersion = options?.requiredVersion;
    this.currentVersion = options?.currentVersion;
  }
}

/// Type Guards

/**
 * Check if an error is a BrewError.
 */
export function isBrewError(error: unknown): error is BrewError {
  return error instanceof BrewError;
}

/**
 * Check if an error is a NetworkError.
 */
export function isNetworkError(error: unknown): error is NetworkError {
  return error instanceof NetworkError;
}

/**
 * A canceled operation, not a failure.
 *
 * Worth a named predicate because an abort is the one ending that raises NO
 * toast of its own: `showBrewFailureToast` returns early on it, and
 * `usePromise` suppresses `onError` for it. Anything holding an in-progress
 * toast therefore has to clear that toast itself on an abort, or leave a
 * spinner running after the user has walked away.
 *
 * Both shapes reaching us are `Error` instances: `child_process.exec` rejects
 * with Node's `AbortError`, and `AbortController.abort()` produces a
 * `DOMException` that also extends `Error`.
 */
export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Check if an error is a BrewLockError.
 */
export function isBrewLockError(error: unknown): error is BrewLockError {
  return error instanceof BrewLockError;
}

/**
 * Check if an error is a DownloadTimeoutError.
 */
export function isDownloadTimeoutError(error: unknown): error is DownloadTimeoutError {
  return error instanceof DownloadTimeoutError;
}

/**
 * Check if an error is a StaleProcessError.
 */
export function isStaleProcessError(error: unknown): error is StaleProcessError {
  return error instanceof StaleProcessError;
}

/**
 * Check if an error is a PackageDisabledError.
 */
export function isPackageDisabledError(error: unknown): error is PackageDisabledError {
  return error instanceof PackageDisabledError;
}

/**
 * Check if an error is a PackageConflictError.
 */
export function isPackageConflictError(error: unknown): error is PackageConflictError {
  return error instanceof PackageConflictError;
}

/**
 * Check if an error is an UnsupportedMacOSError.
 */
export function isUnsupportedMacOSError(error: unknown): error is UnsupportedMacOSError {
  return error instanceof UnsupportedMacOSError;
}

/**
 * Check if an error is recoverable (can be retried).
 * Network errors, lock errors, timeout errors, and stale process errors are typically recoverable.
 * Disabled packages, conflicts, and macOS version errors are NOT recoverable.
 */
export function isRecoverableError(error: unknown): boolean {
  return isNetworkError(error) || isBrewLockError(error) || isDownloadTimeoutError(error) || isStaleProcessError(error);
}

/// Message Detection

/**
 * Patterns that indicate a brew lock/concurrent process error.
 */
const BREW_LOCK_PATTERNS = [
  /lockf:.*already locked/i,
  /another active Homebrew/i,
  /another brew process/i,
  /another.*brew.*update.*process/i,
  /Homebrew is already running/i,
  /Error: Another active Homebrew/i,
  /Error: Another.*brew.*process/i,
  /waiting for lock/i,
  /lock file/i,
  /has already locked/i, // "A `brew upgrade` process has already locked ..."
  /brew upgrade.*process has already/i,
];

/** Optional `<owner>/<repo>/`. Brew rejects extra slashes in a tap name, not punctuation. */
const TAP_PREFIX = "(?:[^\\s/]+/[^\\s/]+/)?";

/** Start of line or a separator, so a short name cannot match mid-token. */
const WORD_START = "(?:^|[\\s'\"])";

/**
 * Why Homebrew declined to upgrade a package it was explicitly named.
 *
 * These are `opoo` warnings, NOT failures: brew prints one, skips the package
 * and exits 0. Without reading them the run reports the package as upgraded
 * when nothing happened — a success message for work that was declined.
 *
 * The shapes differ per kind, are quoted from the installed source, and do NOT
 * all share the `Not upgrading <name>` prefix:
 *
 *   cask/upgrade.rb   "Not upgrading <token>, it is disabled because …"
 *                     "Not upgrading <token>, no version is available for the current platform"
 *                     "Not upgrading <token>, the downloaded artifact has not changed"
 *                     "Not upgrading <token>, the latest version is already installed"
 *                     "The cask '<token>' cannot be upgraded as-is. To fix this, run: …"
 *   cmd/upgrade.rb    "<name> <version> already installed"
 *                     "Not upgrading <name>, the installed version is not below the minimum version …"
 *                     (that last one covers casks too — it is emitted from cmd/upgrade.rb)
 *
 * Deprecation is deliberately absent: brew warns about a deprecated package and
 * upgrades it anyway (formula_installer.rb, cask/installer.rb), so treating it
 * as a skip would report a real upgrade as declined. A DISABLED formula raises
 * and fails; only a disabled cask is an exit-0 skip.
 *
 * The pinned case is absent too — that one is `ofail` when the package is
 * named, and `isPinnedRefusal` handles it.
 *
 * Each reason stays distinct because each asks something different of the user.
 */
export function upgradeSkipReason(output: string, name: string): string | undefined {
  // Anchored to the package we named, with two properties that must both hold:
  //
  //  - A TAP PREFIX is optional. Homebrew names a package in these warnings with
  //    `full_specified_name`, which is `<tap>/<name>` outside homebrew/core
  //    (formula.rb `full_name_with_optional_tap`). `brew outdated --json=v2`
  //    already returns the qualified form, but `brew info --json=v2 --installed`
  //    returns the short name with the tap in a separate field — so the same
  //    package arrives here spelled either way depending on the caller.
  //  - A VERSION SUFFIX is not. `python` must not absorb `python@3.14`'s
  //    warning: those are different formulae.
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const named = new RegExp(`Not upgrading ${TAP_PREFIX}${escaped}, ([^\n]+)`, "i").exec(output);
  if (named) {
    const reason = named[1];
    if (/it is disabled/i.test(reason)) return "Disabled by Homebrew";
    if (/no version is available for the current platform/i.test(reason)) return "No version for this platform";
    if (/the installed version is not below the minimum version/i.test(reason)) return "Installed version is not older";
    if (/artifact has not changed|latest version is already installed/i.test(reason)) return "Already up to date";
    // An unrecognized reason is still a skip; carry brew's own words rather than
    // inventing a category or, worse, reporting an upgrade that did not happen.
    return reason.replace(/\.$/, "");
  }

  // "<name> <version> already installed" — a formula brought up to date as a
  // dependency of an earlier package in the same run is the common case.
  if (new RegExp(`${WORD_START}${TAP_PREFIX}${escaped} \\S+ already installed\\b`, "im").test(output)) {
    return "Already up to date";
  }

  // "The cask '<token>' cannot be upgraded as-is."
  if (new RegExp(`The cask '${TAP_PREFIX}${escaped}' cannot be upgraded as-is`, "i").test(output)) {
    return "Cannot be upgraded as-is — reinstall it";
  }

  return undefined;
}

/**
 * Pattern to detect Homebrew refusing to act on a pinned package.
 *
 * Upgrade, named explicitly (cmd/upgrade.rb, cask/upgrade.rb):
 *   "Error: Not upgrading 1 pinned package:"
 * Uninstall, either kind (uninstall.rb, cask/uninstall.rb):
 *   "Error: <name> is pinned. You must unpin it to uninstall."
 *
 * The extension reads pin state from disk before naming a package, so this is
 * the backstop for a pin that lands between that check and the command.
 *
 * NOTE: it only fires where brew actually FAILS. A named pinned upgrade is
 * `ofail` (exit 1) and reaches a catch. A pinned UNINSTALL is `onoe`, which
 * does not set `Homebrew.failed`, so brew exits 0 and no catch runs — see
 * TODO.md. Do not assume a caller is covered because it calls this.
 */
const PINNED_REFUSAL_PATTERN = /Not upgrading \d+ pinned package|is pinned\. You must unpin it/i;

/**
 * Whether Homebrew refused this operation because the package is pinned.
 */
export function isPinnedRefusal(error: unknown): boolean {
  return PINNED_REFUSAL_PATTERN.test(getErrorMessage(error));
}

/**
 * How brew's uninstall says the package is already gone: `NoSuchKegError`
 * (`exceptions.rb`), `CaskNotInstalledError` (`cask/exceptions.rb`), and
 * `FormulaOrCaskUnavailableError`, which brew's named-args resolution
 * (`cli/named_args.rb`) raises when a name has no keg and no cask. Anchored
 * on "Error: " so a message that merely contains "is not installed"
 * elsewhere does not match.
 */
const NOT_INSTALLED_PATTERN =
  /Error: (No such keg: |Cask '[^']+' is not installed\.|No available formula or cask with the name )/;

/**
 * Whether brew refused an uninstall because the package is not installed,
 * read from stderr as well as the message.
 */
export function isNotInstalledRefusal(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const stderr = (error as { stderr?: unknown }).stderr;
  return NOT_INSTALLED_PATTERN.test(`${typeof stderr === "string" ? stderr : ""}\n${error.message}`);
}

/**
 * Pattern to detect disabled/discontinued packages.
 * Matches: "Error: Cask 'name' has been disabled because it is discontinued upstream! It was disabled on 2024-12-16."
 * Or: "Error: Formula 'name' has been disabled because ..."
 */
const DISABLED_PACKAGE_PATTERN =
  /Error: (Cask|Formula) '([^']+)' has been disabled(?: because (.+?))?(?:! It was disabled on (\d{4}-\d{2}-\d{2}))?/i;

/**
 * Pattern to detect package conflicts.
 * Matches: "Error: Cask 'name' conflicts with 'other'"
 */
const CONFLICT_PATTERN = /Error: (Cask|Formula) '([^']+)' conflicts with '([^']+)'/i;

/**
 * Pattern to detect macOS version requirements.
 * Matches: "Error: Cask 'name' requires macOS >= 12.0"
 */
const MACOS_VERSION_PATTERN = /Error: (Cask|Formula) '([^']+)' requires macOS\s*([><=]+\s*[\d.]+)/i;

/**
 * Homebrew output lines that are not useful in user-facing toast errors.
 */
const BREW_NOISE_LINE_PATTERNS = [
  /^==>\s+Auto-updating Homebrew/i,
  /^Adjust how often this is run/i,
  /^Hide these hints/i,
  /^\$HOMEBREW_/i,
  /^✔︎\s+JSON API/i,
  /^==>\s+Auto-updated Homebrew/i,
  /^==>\s+Updated Homebrew/i,
  /^Updated \d+ taps?/i,
  /^==>\s+New Formulae/i,
  /^==>\s+New Casks/i,
  /^You have \d+ outdated formulae and \d+ outdated casks installed\./i,
];

/**
 * Check if an error message indicates a brew lock error.
 */
export function isBrewLockMessage(message: string): boolean {
  return BREW_LOCK_PATTERNS.some((pattern) => pattern.test(message));
}

/**
 * Check if an error message indicates a disabled package.
 */
export function isDisabledPackageMessage(message: string): boolean {
  return DISABLED_PACKAGE_PATTERN.test(message);
}

/**
 * Parse disabled package details from an error message.
 */
export function parseDisabledPackageMessage(message: string): {
  packageType: "formula" | "cask";
  packageName: string;
  reason?: string;
  disabledDate?: string;
} | null {
  const match = message.match(DISABLED_PACKAGE_PATTERN);
  if (!match) return null;

  return {
    packageType: match[1].toLowerCase() as "formula" | "cask",
    packageName: match[2],
    reason: match[3]?.trim(),
    disabledDate: match[4],
  };
}

/**
 * Check if an error message indicates a package conflict.
 */
export function isConflictMessage(message: string): boolean {
  return CONFLICT_PATTERN.test(message);
}

/**
 * Check if an error message indicates a macOS version requirement.
 */
export function isMacOSVersionMessage(message: string): boolean {
  return MACOS_VERSION_PATTERN.test(message);
}

/**
 * Safely cast an unknown error to an Error instance.
 * If the value is already an Error, returns it as-is.
 * Otherwise, wraps it in a new Error with the string representation.
 */
export function ensureError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

function isNoiseLine(line: string): boolean {
  return BREW_NOISE_LINE_PATTERNS.some((pattern) => pattern.test(line));
}

/**
 * brew ends some errors at a colon and puts the part that matters on indented
 * lines below ("Fix your permissions on:" then one keg per line). Returns the
 * first of those, counting the rest, since a toast message is a single line.
 */
function indentedDetail(rawLines: string[], errorLine: string): string {
  const start = rawLines.map((line) => line.trim()).lastIndexOf(errorLine) + 1;
  const rest = rawLines.slice(start);
  const end = rest.findIndex((line) => !/^\s+\S/.test(line));
  const items = (end === -1 ? rest : rest.slice(0, end)).map((line) => line.trim());
  if (items.length === 0) return "";
  return items.length === 1 ? ` ${items[0]}` : ` ${items[0]} (and ${items.length - 1} more)`;
}

function summarizeBrewOutput(output: string): string {
  const rawLines = output.split(/\r?\n/);
  const lines = rawLines.map((line) => line.trim()).filter(Boolean);

  if (lines.length === 0) {
    return "";
  }

  const errorLines = lines.filter((line) => /^Error:/i.test(line));
  if (errorLines.length > 0) {
    const errorLine = errorLines[errorLines.length - 1];
    return errorLine.endsWith(":") ? errorLine + indentedDetail(rawLines, errorLine) : errorLine;
  }

  const nonNoiseLines = lines.filter((line) => !isNoiseLine(line));
  if (nonNoiseLines.length > 0) {
    return nonNoiseLines[nonNoiseLines.length - 1];
  }

  return lines[lines.length - 1];
}

/**
 * Get a user-friendly error message from an error.
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof BrewLockError) {
    return "Another brew process is already running. Please wait for it to finish and try again.";
  }

  if (error instanceof DownloadTimeoutError) {
    const pkg = error.packageName ? ` for "${error.packageName}"` : "";
    const phase = error.phase ? ` during ${error.phase}` : "";
    return `Download timed out${pkg}${phase}. Please try again.`;
  }

  if (error instanceof StaleProcessError) {
    const pkg = error.packageName ? ` for "${error.packageName}"` : "";
    const phase = error.lastPhase ? ` (stuck at ${error.lastPhase})` : "";
    return `Process appears stuck${pkg}${phase}. The operation was canceled.`;
  }

  if (error instanceof PackageDisabledError) {
    const type = error.packageType ?? "package";
    const typeName = type.charAt(0).toUpperCase() + type.slice(1);
    let message = `${typeName} "${error.packageName}" has been discontinued`;
    if (error.reason) {
      message += `: ${error.reason}`;
    }
    if (error.disabledDate) {
      message += ` (disabled on ${error.disabledDate})`;
    }
    return message;
  }

  if (error instanceof PackageConflictError) {
    const conflicts = error.conflictsWith?.join(", ") ?? "another package";
    return `"${error.packageName}" conflicts with ${conflicts}. Please uninstall the conflicting package first.`;
  }

  if (error instanceof UnsupportedMacOSError) {
    let message = `"${error.packageName}" requires a different macOS version`;
    if (error.requiredVersion) {
      message += ` (requires ${error.requiredVersion})`;
    }
    return message;
  }

  if (error instanceof NetworkError) {
    if (error.statusCode) {
      return `Network error (HTTP ${error.statusCode}): ${error.message}`;
    }
    return `Network error: ${error.message}`;
  }

  if (error instanceof BrewNotFoundError) {
    return `Homebrew not found: ${error.message}`;
  }

  if (error instanceof PackageNotFoundError) {
    const type = error.packageType ?? "package";
    return `${type.charAt(0).toUpperCase() + type.slice(1)} not found: ${error.packageName ?? error.message}`;
  }

  if (error instanceof BrewCommandError) {
    // Check for null exit code (process was killed/canceled)
    if (error.exitCode === undefined || error.exitCode === null) {
      return "Canceled";
    }
    // Check if the stderr contains a known error pattern for better messages
    if (error.stderr) {
      // Check for disabled package
      const disabledInfo = parseDisabledPackageMessage(error.stderr);
      if (disabledInfo) {
        let message = `${disabledInfo.packageType.charAt(0).toUpperCase() + disabledInfo.packageType.slice(1)} "${disabledInfo.packageName}" has been discontinued`;
        if (disabledInfo.reason) {
          message += `: ${disabledInfo.reason}`;
        }
        if (disabledInfo.disabledDate) {
          message += ` (disabled on ${disabledInfo.disabledDate})`;
        }
        return message;
      }
      return summarizeBrewOutput(error.stderr);
    }
    return summarizeBrewOutput(error.message);
  }

  if (error instanceof BrewError) {
    return error.message;
  }

  if (error instanceof Error) {
    // Handle abort errors with user-friendly message
    if (error.name === "AbortError") {
      return "Canceled";
    }

    // Check for ExecError-like objects
    const execError = error as { stderr?: string; stdout?: string };
    // git's own complaint, buried under brew's echo of the clone command line.
    const missingRepo = execError.stderr && /fatal: repository '([^']+?)\/?' not found/.exec(execError.stderr);
    if (missingRepo) {
      return `No repo found at ${missingRepo[1].replace(/^https:\/\//, "")}`;
    }
    if (execError.stderr) {
      // Check for disabled package in raw stderr
      const disabledInfo = parseDisabledPackageMessage(execError.stderr);
      if (disabledInfo) {
        let message = `${disabledInfo.packageType.charAt(0).toUpperCase() + disabledInfo.packageType.slice(1)} "${disabledInfo.packageName}" has been discontinued`;
        if (disabledInfo.reason) {
          message += `: ${disabledInfo.reason}`;
        }
        if (disabledInfo.disabledDate) {
          message += ` (disabled on ${disabledInfo.disabledDate})`;
        }
        return message;
      }
      return summarizeBrewOutput(execError.stderr);
    }
    return summarizeBrewOutput(error.message);
  }

  return String(error);
}

/**
 * The failure wording for a failed check-for-upgrades, shared by the
 * full-screen failure view and the fetch-failure toast so the two surfaces
 * cannot drift apart.
 */
export function outdatedFetchFailureCopy(error: unknown): { title: string; message: string } {
  const isLock = isBrewLockError(error);
  return {
    title: isLock ? "Brew Is Busy" : "Failed to Check for Upgrades",
    message: isLock ? "Another brew process is running. Please wait and try again." : getErrorMessage(error),
  };
}

/**
 * The Adopt scan's derived cask index is missing, damaged or empty.
 *
 * Distinct from a generic failure because the recovery is specific and the
 * alternative is worse than an error: rendering an empty list would tell the
 * user nothing on their Mac is adoptable, which is a different claim from
 * "we could not look".
 */
export class AdoptIndexUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdoptIndexUnavailableError";
  }
}
