/**
 * Utilities module.
 *
 * Re-exports all utility functions and types.
 */

// Types
export type {
  ExecError,
  ExecResult,
  Nameable,
  Cask,
  CaskDependency,
  Formula,
  FormulaRequirement,
  InstalledVersion,
  Versions,
  OutdatedFormula,
  OutdatedCask,
  Pinnable,
  PinKind,
  InstallableResults,
  OutdatedResults,
  InstalledMap,
  DownloadProgress,
  DownloadProgressCallback,
} from "./types";

// Preferences
export { preferences } from "./preferences";

// Logger
export { logger, brewLogger, cacheLogger, actionsLogger, fetchLogger, searchLogger, uiLogger } from "./logger";

// Errors
export {
  BrewError,
  NetworkError,
  ParseError,
  BrewCommandError,
  BrewNotFoundError,
  CacheError,
  BrewLockError,
  DownloadTimeoutError,
  StaleProcessError,
  PackageNotFoundError,
  PackageDisabledError,
  PackageConflictError,
  UnsupportedMacOSError,
  isBrewError,
  isNetworkError,
  isAbortError,
  isBrewLockError,
  isPinnedRefusal,
  isNotInstalledRefusal,
  upgradeSkipReason,
  isDownloadTimeoutError,
  isStaleProcessError,
  isPackageDisabledError,
  isPackageConflictError,
  isUnsupportedMacOSError,
  isRecoverableError,
  getErrorMessage,
  outdatedFetchFailureCopy,
  isBrewLockMessage,
  isDisabledPackageMessage,
  parseDisabledPackageMessage,
  isConflictMessage,
  isMacOSVersionMessage,
  ensureError,
} from "./errors";

// Cache
export { supportPath, bundleIdentifier, cachePath, clearCache } from "./cache";
export { markOutdatedSnapshotDirty, clearOutdatedSnapshotDirty, isOutdatedSnapshotDirty } from "./outdated-dirty";
export { changingHomebrew } from "./brew/widget-invalidation";

// Toast
export { copyLogsAction, showActionToast, showBrewFailureToast } from "./toast";
export type { ActionToastHandle } from "./toast";

// Array extensions (side-effect import to add prototype methods)
import "./array";

// Async utilities
export { wait } from "./async";

// Text utilities
export { pluralize, formatCount, codeBlock } from "./text";

// Memory diagnostics
export {
  memoryLogger,
  logMemory,
  takeMemorySnapshot,
  withMemoryTracking,
  withMemoryTrackingSync,
  getMemorySummary,
} from "./memory";
export type { MemorySnapshot, MemoryDelta, MemoryTrackingResult, CallerInfo } from "./memory";

// Brew utilities
export * from "./brew";

// Re-export upgrade types for convenience
export type {
  UpgradePackage,
  UpgradePackageStatus,
  UpgradeEvent,
  UpgradeEventCallback,
  UpgradeSummary,
} from "./brew/upgrade";

// Re-export progress types and constants for convenience
export type { BrewPhase, BrewProgress, ProgressCallback, ExecBrewWithProgressOptions } from "./brew/progress";
export { DEFAULT_STALE_TIMEOUT_MS, DOWNLOAD_PHASE_TIMEOUT_MS } from "./brew/progress";

// Re-export upgrade options
export type { UpgradeOptions } from "./brew/upgrade";
