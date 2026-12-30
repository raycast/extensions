/** Package source types managed by WinGet. */
type WingetSource = "winget" | "msstore";

/** Row fields that winget's 120-column table renderer truncated with "…". */
type TruncatedField = "name" | "id" | "version" | "available";

/** Base package information from table commands. */
interface WingetPackage {
  name: string;
  id: string;
  version: string;
  source: WingetSource;
  /** Present when winget truncated one of the row's fields (see parser truncation policy). */
  truncatedFields?: TruncatedField[];
}

/** Package from `winget search`. */
interface WingetSearchPackage extends WingetPackage {
  source: WingetSource;
}

/** Package from `winget list` (installed). */
interface WingetInstalledPackage extends WingetPackage {
  available?: string;
}

/** Package from `winget upgrade`. */
interface WingetUpgradePackage extends WingetPackage {
  available: string;
  /**
   * True for rows from the "require explicit targeting" section of
   * `winget upgrade` output. Still upgradable: every upgrade we run targets
   * `--exact --id`, which is exactly the explicit targeting winget asks for.
   */
  requiresExplicitTargeting?: boolean;
}

/** Pinned package entry from `winget pin list`. */
interface WingetPinnedPackage {
  id: string;
  version?: string;
  source: WingetSource;
}

/** Detailed package information from `winget show`. */
interface WingetPackageDetails {
  id: string;
  name: string;
  version: string;
  publisher?: string;
  author?: string;
  moniker?: string;
  description?: string;
  homepage?: string;
  license?: string;
  releaseDate?: string;
  tags?: string[];
}

/** Available versions from `winget show --versions` (newest first). */
interface WingetVersionList {
  id: string;
  name: string;
  versions: string[];
}

/** Progress state parsed from streaming operation output. */
type WingetProgressState =
  | { type: "initializing" }
  | {
      type: "downloading";
      current: number;
      total: number;
      unit: "MB" | "GB" | "%";
    }
  | { type: "verifying" }
  | { type: "installing" }
  | { type: "uninstalling" }
  | { type: "repairing" }
  /** Advisory: the process is alive but has printed nothing for a while. */
  | { type: "stalled"; silentMinutes: number }
  | { type: "complete"; success: boolean; message?: string };

/** Terminal result of a winget operation. */
interface WingetOperationResult {
  success: boolean;
  /** The operation had nothing to do (already installed / no upgrade / not pinned…). */
  noop?: boolean;
  /** Set if and only if the operation was aborted via the caller's signal. */
  cancelled?: boolean;
  message?: string;
  exitCode?: number;
  downloadPath?: string;
  errorCode?: string;
  installerLogPath?: string;
}

/** Options for operation commands (mutations). */
interface WingetExecutorOptions {
  timeout?: number;
  onProgress?: (state: WingetProgressState) => void;
  signal?: AbortSignal;
  /** Receives the spawned winget PID (lock orphan-detection registers it). */
  onSpawn?: (pid: number) => void;
  /**
   * Called when execution falls back to an elevated winget relaunch (UAC
   * prompt). Output is not observable across the elevation boundary — no
   * progress, and the child cannot be killed from this unelevated process, so
   * the caller must stop honouring cancellation for the rest of the run.
   */
  onElevated?: () => void;
}

/** Internal spawn options. */
interface SpawnWingetOptions {
  onStdout?: (chunk: string) => void;
  onStderr?: (chunk: string) => void;
  signal?: AbortSignal;
  timeout?: number;
  /**
   * Arms the no-output watchdog (mutations only): called with the silent
   * duration once per additional minute after the threshold. Advisory — the
   * process keeps running; cancellation is the caller's escape hatch.
   */
  onSilence?: (silentMinutes: number) => void;
  onSpawn?: (pid: number) => void;
}

/** Raw result of a winget process run. */
interface ExecutorResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/** Target package passed into an elevated batch upgrade run. */
interface BatchUpgradeTarget {
  id: string;
  name: string;
  source: WingetSource;
}

/** Per-package raw completion payload from the elevated batch helper. */
interface BatchUpgradeRawResult {
  exitCode: number;
  stdout: string;
  usedForce?: boolean;
}

/** Terminal summary of an elevated batch helper invocation. */
interface BatchUpgradeResult {
  uacDeclined: boolean;
  cancelled: boolean;
  completedCount: number;
  exitCode: number;
}

export {
  type BatchUpgradeRawResult,
  type BatchUpgradeResult,
  type BatchUpgradeTarget,
  type ExecutorResult,
  type SpawnWingetOptions,
  type TruncatedField,
  type WingetExecutorOptions,
  type WingetInstalledPackage,
  type WingetOperationResult,
  type WingetPackage,
  type WingetPackageDetails,
  type WingetPinnedPackage,
  type WingetProgressState,
  type WingetSearchPackage,
  type WingetSource,
  type WingetUpgradePackage,
  type WingetVersionList,
};
