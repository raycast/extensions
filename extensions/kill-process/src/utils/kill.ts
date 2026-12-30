import { execFile } from "child_process";
import { platform as currentPlatform } from "process";

/**
 * Killing processes on Windows and finding out whether it worked.
 *
 * Three things shape this file:
 *
 * - A process id alone does not name a process. Windows hands the id of a process that
 *   exited to the next one that starts, and a confirmation or an administrator prompt can
 *   stay open for minutes. Every target therefore carries its creation time, and the script
 *   that does the killing checks both right before it acts.
 * - Whether a process has a window, and whether that window is frozen, is looked up at the
 *   moment of the kill, not taken from the list the user was looking at.
 * - The outcome is decided by which targets are still running afterwards, never by what
 *   `taskkill` printed or returned: it answers "SUCCESS" after merely posting a close
 *   message to a frozen window, and its error texts are translated on non-English Windows.
 */
export type KillTarget = {
  id: number;
  /** Creation time token from the process list; empty or missing when it is not known. */
  startedAt?: string;
};

export type KillOutcome =
  /** Every targeted process is gone. */
  | "killed"
  /** An app was asked to close and is still running; it may be asking to save. */
  | "still-running"
  /** A forced kill left the process alive, which on Windows means it needs more rights. */
  | "access-denied"
  /** The user declined the administrator prompt, so nothing was attempted. */
  | "cancelled"
  /** None of the targets exists any more (or no process has the given name). */
  | "not-found";

export type KillResult = {
  outcome: KillOutcome;
  /** Targeted processes that are still running, descendants included. */
  survivors: KillTarget[];
  /** Whether a forced kill was attempted, by request or because nothing gentler applied. */
  forced: boolean;
};

export type KillRequest = {
  /** The processes to end. Ignored when `name` is given. */
  targets?: KillTarget[];
  /** End every process with this name instead. It is compared literally, never as a pattern. */
  name?: string;
  force: boolean;
  /** Also end the processes the targets started. */
  tree?: boolean;
  /**
   * Targets whose window was frozen when they were listed. They are forced without being
   * asked to close first, but only if the window is still frozen now.
   */
  notRespondingIds?: number[];
};

export type ScriptResult = { exitCode: number; stdout: string };
export type ScriptRunner = (script: string, environment?: Record<string, string>) => Promise<ScriptResult>;

/** How long a process gets to exit after it was told to. Windowed apps need time to close. */
const GRACEFUL_EXIT_TIMEOUT_MS = 3000;
const FORCED_EXIT_TIMEOUT_MS = 2000;

/** Windows error code for "The operation was canceled by the user", used for a declined prompt. */
export const ELEVATION_DECLINED_EXIT_CODE = 1223;
/** Reported by the elevation wrapper when the elevated script outlived the time it was given. */
export const ELEVATED_TIMEOUT_EXIT_CODE = 258;

/** The name reaches the script through the environment, as data that PowerShell never parses. */
const NAME_VARIABLE = "KILL_PROCESS_NAME";

export function isValidProcessId(processId: unknown): processId is number {
  return typeof processId === "number" && Number.isInteger(processId) && processId > 0;
}

/**
 * Whether the process holding an id now is another one than the process that was confirmed,
 * judged by creation time. Without a creation time on either side there is nothing to compare.
 */
export function isDifferentProcess(
  confirmedStartedAt: string | undefined,
  currentStartedAt: string | undefined,
): boolean {
  return Boolean(confirmedStartedAt) && Boolean(currentStartedAt) && confirmedStartedAt !== currentStartedAt;
}

/**
 * Targets are written into the script as literals, so they are held to digits only. Nothing
 * else about a process (its name, its path) is ever put into script text.
 */
function toTargetLiterals(targets: KillTarget[]): string {
  if (targets.length === 0) {
    throw new Error("A kill needs at least one process.");
  }
  return targets
    .map((target) => {
      const startedAt = target.startedAt ?? "";
      if (!isValidProcessId(target.id) || !/^\d*$/.test(startedAt)) {
        throw new Error("A kill needs valid process ids.");
      }
      return `@{ id = ${target.id}; start = '${startedAt}' }`;
    })
    .join(", ");
}

function toIdLiterals(processIds: number[]): string {
  if (processIds.some((id) => !isValidProcessId(id))) {
    throw new Error("A kill needs valid process ids.");
  }
  return processIds.join(", ");
}

/** Shared by every script: the process table, and the creation time token of a process. */
const SCRIPT_PRELUDE = `
$ErrorActionPreference = 'SilentlyContinue'
function Get-Start($process) {
  if ($process.CreationDate) { [string]$process.CreationDate.ToUniversalTime().Ticks } else { '' }
}
function Read-Table { @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CreationDate) }
`;

/**
 * The script that ends processes. In order:
 *
 * 1. Find the targets that still exist as the same processes (same id and creation time),
 *    or every process with the given name. With `tree`, add what they started.
 * 2. Unless forced: ask every target that has a window to close, the same thing clicking
 *    its X does, and give it a few seconds. A window that was listed as frozen and still is
 *    gets no such request. If an app that was asked is still there, stop and report it: it
 *    may be asking to save, and forcing it is the user's call.
 * 3. Terminate whatever is left: processes without a window (there is no gentler way),
 *    frozen ones, and helpers that outlived their app.
 * 4. Report which targets are still running.
 */
export function buildKillScript(request: KillRequest): string {
  const byName = request.name !== undefined;
  if (byName && request.name!.trim() === "") {
    throw new Error("A process name is required.");
  }

  return `${SCRIPT_PRELUDE}
$targets = @(${byName ? "" : toTargetLiterals(request.targets ?? [])})
$frozenIds = @(${toIdLiterals(request.notRespondingIds ?? [])})
$force = $${request.force ? "true" : "false"}
$tree = $${request.tree ? "true" : "false"}
$taskkill = Join-Path $env:SystemRoot 'System32\\taskkill.exe'

$table = Read-Table
$wanted = @{}
${
  byName
    ? `$name = $env:${NAME_VARIABLE}
foreach ($process in $table) {
  if (($process.Name -replace '\\.[^.]*$', '') -eq $name -or $process.Name -eq $name) {
    $wanted[[int]$process.ProcessId] = Get-Start $process
  }
}`
    : `$byId = @{}
foreach ($process in $table) { $byId[[int]$process.ProcessId] = $process }
foreach ($target in $targets) {
  $process = $byId[$target.id]
  if (-not $process) { continue }
  $start = Get-Start $process
  if ($target.start -ne '' -and $start -ne $target.start) { continue }
  $wanted[$target.id] = $start
}`
}
if ($tree) {
  $grew = $true
  while ($grew) {
    $grew = $false
    foreach ($process in $table) {
      $id = [int]$process.ProcessId
      $parent = [int]$process.ParentProcessId
      if ($id -eq 0 -or $wanted.ContainsKey($id) -or -not $wanted.ContainsKey($parent)) { continue }
      $start = Get-Start $process
      # A child is never older than its parent; an older process merely kept the id of a parent that is gone.
      if ($start -ne '' -and $wanted[$parent] -ne '' -and [long]$start -lt [long]$wanted[$parent]) { continue }
      $wanted[$id] = $start
      $grew = $true
    }
  }
}
# This script must live long enough to report.
$wanted.Remove($PID)
$found = $wanted.Count
$asked = @()

function Get-Remaining {
  $left = @{}
  foreach ($process in (Read-Table)) {
    $id = [int]$process.ProcessId
    if ($wanted.ContainsKey($id) -and ($wanted[$id] -eq '' -or (Get-Start $process) -eq $wanted[$id])) { $left[$id] = $wanted[$id] }
  }
  $left
}
function Wait-Exit($milliseconds) {
  $deadline = (Get-Date).AddMilliseconds($milliseconds)
  $left = Get-Remaining
  while ($left.Count -gt 0 -and (Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 150
    $left = Get-Remaining
  }
  $left
}
function Write-Result($left, $forced) {
  $survivors = @()
  foreach ($id in $left.Keys) { $survivors += @{ id = $id; start = $left[$id] } }
  @{ found = $found; asked = @($asked); forced = $forced; survivors = $survivors } | ConvertTo-Json -Compress -Depth 3
}

if ($found -eq 0) { Write-Result @{} $false; exit 0 }

if (-not $force) {
  foreach ($process in @(Get-Process -Id @($wanted.Keys) | Where-Object { $_.MainWindowHandle -ne 0 })) {
    $id = [int]$process.Id
    if ($frozenIds -contains $id -and -not $process.Responding) { continue }
    & $taskkill /PID $id 2>&1 | Out-Null
    # A refused request (an elevated app) is not "asked and still open": it goes on to the forced kill, whose failure reads as access denied.
    if ($LASTEXITCODE -eq 0) { $asked += $id }
  }
  if ($asked.Count -gt 0) {
    $left = Wait-Exit ${GRACEFUL_EXIT_TIMEOUT_MS}
    if (@($asked | Where-Object { $left.ContainsKey($_) }).Count -gt 0) { Write-Result $left $false; exit 0 }
  }
}

$left = Get-Remaining
$forced = $false
if ($left.Count -gt 0) {
  $forced = $true
  $arguments = @('/F')
  foreach ($id in $left.Keys) { $arguments += '/PID'; $arguments += [string]$id }
  & $taskkill $arguments 2>&1 | Out-Null
  $left = Wait-Exit ${FORCED_EXIT_TIMEOUT_MS}
}
Write-Result $left $forced
`;
}

/** Reports which of the targets still exist as the same processes, without touching them. */
export function buildCheckScript(targets: KillTarget[]): string {
  return `${SCRIPT_PRELUDE}
$targets = @(${toTargetLiterals(targets)})
$byId = @{}
foreach ($process in (Read-Table)) { $byId[[int]$process.ProcessId] = $process }
$survivors = @()
foreach ($target in $targets) {
  $process = $byId[$target.id]
  if ($process -and ($target.start -eq '' -or (Get-Start $process) -eq $target.start)) { $survivors += @{ id = $target.id; start = $target.start } }
}
@{ found = $targets.Count; asked = @(); forced = $true; survivors = $survivors } | ConvertTo-Json -Compress -Depth 3
`;
}

/**
 * What runs with administrator rights. It is kept as short as it can be, because it travels
 * inside another command line, and it checks each target again: the prompt it follows may
 * have been on screen for a long time.
 */
export function buildElevatedKillScript(targets: KillTarget[]): string {
  return `$ErrorActionPreference = 'SilentlyContinue'
$arguments = @('/F')
foreach ($target in @(${toTargetLiterals(targets)})) {
  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($target.id)" -Property ProcessId,CreationDate
  if (-not $process) { continue }
  $start = if ($process.CreationDate) { [string]$process.CreationDate.ToUniversalTime().Ticks } else { '' }
  if ($target.start -eq '' -or $start -eq $target.start) { $arguments += '/PID'; $arguments += [string]$target.id }
}
if ($arguments.Count -gt 1) { & (Join-Path $env:SystemRoot 'System32\\taskkill.exe') $arguments 2>&1 | Out-Null }
`;
}

function encodePowerShellCommand(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

/**
 * Starts the elevated script through the Windows consent prompt (UAC). The extension never
 * sees or stores a password. A declined prompt makes Start-Process throw with error 1223;
 * anything else that goes wrong is reported as a plain failure, not as a cancellation.
 */
export function buildElevationScript(targets: KillTarget[]): string {
  return wrapInElevation(buildElevatedKillScript(targets));
}

/**
 * Runs `script` in a PowerShell with administrator rights; see buildElevationScript.
 *
 * With `helperTimeoutMs` the wrapper hands back the exit code of the elevated script, and
 * `ELEVATED_TIMEOUT_EXIT_CODE` when it has not finished in that time. The elevated script
 * cannot return anything else: it has no output and no environment of ours.
 */
export function wrapInElevation(script: string, helperTimeoutMs?: number): string {
  const encoded = encodePowerShellCommand(script);
  const start = `Start-Process -FilePath $powershell -ArgumentList '-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand','${encoded}' -Verb RunAs -WindowStyle Hidden`;
  const run =
    helperTimeoutMs === undefined
      ? `${start} -Wait -ErrorAction Stop
  exit 0`
      : `$helper = ${start} -PassThru -ErrorAction Stop
  if (-not $helper.WaitForExit(${Math.max(1000, Math.round(helperTimeoutMs))})) { exit ${ELEVATED_TIMEOUT_EXIT_CODE} }
  exit $helper.ExitCode`;
  return `
try {
  $powershell = Join-Path $PSHOME 'powershell.exe'
  ${run}
} catch {
  $code = 1
  $exception = $_.Exception
  while ($exception) {
    if ($exception.NativeErrorCode -eq ${ELEVATION_DECLINED_EXIT_CODE}) { $code = ${ELEVATION_DECLINED_EXIT_CODE} }
    $exception = $exception.InnerException
  }
  exit $code
}
`;
}

type RawTarget = { id?: number; start?: string | number | null };
type RawReport = {
  found?: number;
  asked?: number[] | number | null;
  forced?: boolean;
  survivors?: RawTarget[] | RawTarget | null;
};

/** ConvertTo-Json writes a one-element array as a bare value, and an empty one as null. */
function asArray<T>(value: T[] | T | null | undefined): T[] {
  if (value == null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

export function parseKillReport(stdout: string): KillResult {
  let report: RawReport;
  try {
    const text = stdout.trim();
    report = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as RawReport;
  } catch {
    throw new Error("The kill command did not report what it did.");
  }
  if (typeof report?.found !== "number") {
    throw new Error("The kill command did not report what it did.");
  }

  const survivors = asArray(report.survivors).flatMap((item): KillTarget[] =>
    isValidProcessId(item?.id) ? [{ id: item.id, startedAt: String(item.start ?? "") }] : [],
  );
  const forced = report.forced === true;
  if (report.found === 0) {
    return { outcome: "not-found", survivors: [], forced: false };
  }
  if (survivors.length === 0) {
    return { outcome: "killed", survivors, forced };
  }

  const asked = new Set(asArray(report.asked));
  const declined = !forced && survivors.some((survivor) => asked.has(survivor.id));
  return { outcome: declined ? "still-running" : "access-denied", survivors, forced };
}

export const runPowerShell: ScriptRunner = (script, environment) =>
  new Promise((resolve) => {
    execFile(
      "powershell",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encodePowerShellCommand(script)],
      { windowsHide: true, encoding: "utf8", env: environment ? { ...process.env, ...environment } : process.env },
      (error, stdout) => {
        resolve({ exitCode: !error ? 0 : typeof error.code === "number" ? error.code : 1, stdout: stdout ?? "" });
      },
    );
  });

export async function killOnWindows(request: KillRequest, run: ScriptRunner = runPowerShell): Promise<KillResult> {
  const environment = request.name === undefined ? undefined : { [NAME_VARIABLE]: request.name };
  const { stdout } = await run(buildKillScript(request), environment);
  return parseKillReport(stdout);
}

/** The forced kill again, with administrator rights the user grants in the Windows prompt. */
export async function killElevatedOnWindows(
  targets: KillTarget[],
  run: ScriptRunner = runPowerShell,
): Promise<KillResult> {
  const { exitCode } = await run(buildElevationScript(targets));
  if (exitCode === ELEVATION_DECLINED_EXIT_CODE) {
    return { outcome: "cancelled", survivors: targets, forced: true };
  }
  if (exitCode !== 0) {
    // Not a refusal by the user or by Windows: the elevated command never ran.
    throw new Error("The administrator prompt could not be opened.");
  }

  // The elevated process cannot hand back a result, so look at what is left.
  const { stdout } = await run(buildCheckScript(targets));
  const { survivors } = parseKillReport(stdout);
  // Still alive after an elevated kill: Windows protects the process (antivirus, csrss, ...).
  return { outcome: survivors.length === 0 ? "killed" : "access-denied", survivors, forced: true };
}

/**
 * Processes whose death takes the session or the whole system with it. Windows blocks most
 * of these for a normal user, but an elevated kill gets through and ends in a blue screen,
 * a forced restart or a sign-out, so they deserve a confirmation that cannot be turned off.
 */
const CRITICAL_PROCESSES: Record<string, string[]> = {
  win32: ["system", "registry", "smss", "csrss", "wininit", "winlogon", "services", "lsass", "lsaiso", "svchost"],
  darwin: ["kernel_task", "launchd", "windowserver", "loginwindow"],
};

export function isCriticalProcess(processName: string, platform: string = currentPlatform): boolean {
  const name = processName
    .trim()
    .toLowerCase()
    .replace(/\.exe$/, "");
  return (CRITICAL_PROCESSES[platform] ?? []).includes(name);
}
