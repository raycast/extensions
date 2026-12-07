import { createHash } from "crypto";
import {
  ELEVATED_TIMEOUT_EXIT_CODE,
  ELEVATION_DECLINED_EXIT_CODE,
  isValidProcessId,
  runPowerShell,
  ScriptRunner,
  wrapInElevation,
} from "./kill";

/**
 * Windows services behind processes.
 *
 * Some processes come back seconds after they are killed, because a service started them
 * and starts them again. Killing is the wrong tool there: the service has to be stopped, or
 * disabled so that it also stays off after a restart.
 *
 * Scope, on purpose: only services that run in a process of their own, from outside the
 * Windows folder, and that no running service depends on. Everything else is named to the
 * user but never touched. The rule is checked twice: when the service is looked up, and
 * again by the elevated script at the moment it acts, against what Windows reports then.
 */
export type WindowsService = {
  /** The service's key name, e.g. `OVRService`. */
  name: string;
  /** What Windows shows for it, e.g. `Oculus VR Runtime Service`. */
  displayName: string;
  /** The process the service runs in; 0 when it is not running. */
  processId: number;
  /** When that process was created, in the form the process list uses; "" when unknown. */
  processStartedAt: string;
  startMode: ServiceStartMode;
  /** True for every state but stopped: paused and pending services still own their process. */
  isRunning: boolean;
  /** False when the service shares its process with other services. */
  hasOwnProcess: boolean;
  /** The command line Windows starts it with. */
  path: string;
  /** Decided by Windows against its real folder. True also when the path cannot be resolved. */
  isPartOfWindows: boolean;
  /** Running services that need this one. Stopping it would take them down too. */
  runningDependents: string[];
};

/** `Delayed` is an automatic start a couple of minutes after Windows has started. */
export type ServiceStartMode = "Automatic" | "Delayed" | "Manual" | "Disabled" | "Other";

export type ServiceAction = "stop" | "disable" | "enable";

/** What the elevated script is told to act on: a name, and the executable that was confirmed. */
export type ServiceTarget = {
  name: string;
  /** `hashServicePath` of the service's command line; absent for records older than this check. */
  pathHash?: string;
};

export type ServiceControlResult =
  | { outcome: "cancelled" }
  /**
   * Nothing was changed, on purpose: the service is gone, is no longer the one that was
   * confirmed (or no longer one this extension touches), is needed by running services, or
   * was enabled by someone else already.
   */
  | { outcome: "refused"; reason: "gone" | "changed" | "needed-by-others" | "already-enabled" }
  /** `done`: the action took. `unchanged`: Windows did not do it, e.g. a protected service. */
  | { outcome: "done" | "unchanged"; startMode: ServiceStartMode; isRunning: boolean };

/** Why a service is, or is not, offered for stopping and disabling. */
export type ServiceControl = "allowed" | "part-of-windows" | "shared-process" | "unsupported-name" | "needed-by-others";

/** Service names reach unelevated scripts through the environment, as data. */
const SERVICE_VARIABLE = "KILL_PROCESS_SERVICE";

const STOP_TIMEOUT_MS = 15_000;
/** The elevated script only issues commands; starting a service is what can take long. */
const ELEVATED_TIMEOUT_MS: Record<ServiceAction, number> = { stop: 45_000, disable: 45_000, enable: 75_000 };
const MAX_ANCESTORS = 16;

/** Exit codes of the elevated script, its only way to say what happened. */
const EXIT = {
  gone: 31,
  changed: 32,
  neededByOthers: 33,
  configFailed: 34,
  stopRefused: 35,
  alreadyEnabled: 36,
  startFailed: 37,
  failed: 39,
} as const;

/**
 * The elevated script cannot be handed an environment, so there the name is written into
 * the script. It is only ever written when it consists of these characters, none of which
 * can end a single-quoted PowerShell string, act as a wildcard, or escape a WQL filter.
 */
const SCRIPTABLE_SERVICE_NAME = /^[A-Za-z0-9 _.$+()-]{1,256}$/;
const PATH_HASH = /^[0-9a-f]{64}$/;

/**
 * PowerShell: whether the executable of a service command line lies in the Windows folder,
 * judged against the folder Windows really runs from. Anything that cannot be resolved to a
 * file on a drive counts as part of Windows, so that doubt never widens what is touched.
 */
const TEST_PART_OF_WINDOWS = String.raw`
function Test-PartOfWindows([string]$commandLine) {
  try {
    $text = [Environment]::ExpandEnvironmentVariables($commandLine).Trim()
    if ($text.StartsWith('\??\')) { $text = $text.Substring(4) }
    if ($text.StartsWith('"')) {
      $end = $text.IndexOf('"', 1)
      if ($end -lt 2) { return $true }
      $file = $text.Substring(1, $end - 1)
    } else {
      $at = $text.IndexOf('.exe', [StringComparison]::OrdinalIgnoreCase)
      if ($at -lt 1) { return $true }
      $file = $text.Substring(0, $at + 4)
    }
    if ($file -notmatch '^[A-Za-z]:\\') { return $true }
    $full = [System.IO.Path]::GetFullPath($file)
    $root = [System.IO.Path]::GetFullPath($env:SystemRoot).TrimEnd('\') + '\'
    return $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)
  } catch { return $true }
}
`;

/** Identifies the executable a service runs, in a form that is safe to write into a script. */
export function hashServicePath(path: string): string {
  return createHash("sha256").update(path, "utf8").digest("hex");
}

/**
 * A process and the processes that started it, nearest first. A parent id can outlive the
 * parent: when the process it now belongs to was created after its "child", it is a
 * stranger that was given a reused id, and the chain ends there.
 */
export function getAncestry(
  processId: number,
  parentById: Map<number, number>,
  startedAtById: Map<number, string | undefined> = new Map(),
): number[] {
  const chain: number[] = [];
  let current = processId;
  while (isValidProcessId(current) && !chain.includes(current) && chain.length < MAX_ANCESTORS) {
    chain.push(current);
    const parent = parentById.get(current);
    if (parent === undefined) {
      break;
    }
    const childStart = startedAtById.get(current);
    const parentStart = startedAtById.get(parent);
    if (childStart && parentStart && BigInt(parentStart) > BigInt(childStart)) {
      break;
    }
    current = parent;
  }
  return chain;
}

function toStartMode(startMode: unknown, isDelayed: unknown): ServiceStartMode {
  switch (String(startMode ?? "").toLowerCase()) {
    case "auto":
    case "automatic":
      return isDelayed === true ? "Delayed" : "Automatic";
    case "manual":
      return "Manual";
    case "disabled":
      return "Disabled";
    default:
      return "Other";
  }
}

/** ConvertTo-Json writes a one-element array as a bare value, and an empty one as null. */
function asArray<T>(value: T[] | T | null | undefined): T[] {
  if (value == null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

export function buildServiceLookupScript(processIds: number[]): string {
  if (processIds.length === 0 || processIds.some((id) => !isValidProcessId(id))) {
    throw new Error("A service lookup needs valid process ids.");
  }
  const filter = processIds.map((id) => `ProcessId = ${id}`).join(" OR ");

  return `
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch { }
${TEST_PART_OF_WINDOWS}
$services = @(Get-CimInstance Win32_Service -Filter '${filter}' -Property Name,DisplayName,ProcessId,StartMode,State,ServiceType,PathName,DelayedAutoStart |
  ForEach-Object {
    $start = ''
    try {
      $process = Get-CimInstance Win32_Process -Filter "ProcessId = $([int]$_.ProcessId)" -Property ProcessId,CreationDate
      if ($process.CreationDate) { $start = [string]$process.CreationDate.ToUniversalTime().Ticks }
    } catch { }
    $dependents = @()
    if ($_.Name -match '${SCRIPTABLE_SERVICE_NAME.source}') {
      try { $dependents = @((Get-Service -Name $_.Name).DependentServices | Where-Object { [string]$_.Status -ne 'Stopped' } | ForEach-Object { [string]$_.DisplayName }) } catch { }
    }
    @{
      name = $_.Name
      displayName = $_.DisplayName
      pid = $_.ProcessId
      start = $start
      startMode = $_.StartMode
      delayed = $_.DelayedAutoStart
      state = $_.State
      type = $_.ServiceType
      path = $_.PathName
      windows = (Test-PartOfWindows ([string]$_.PathName))
      dependents = $dependents
    }
  })
@{ services = $services } | ConvertTo-Json -Compress -Depth 4
`;
}

type RawService = {
  name?: string;
  displayName?: string | null;
  pid?: number;
  start?: string | number | null;
  startMode?: string;
  delayed?: boolean | null;
  state?: string;
  type?: string;
  path?: string | null;
  windows?: boolean | null;
  dependents?: string[] | string | null;
};

function parseJson<T>(stdout: string): T {
  const text = stdout.trim();
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as T;
}

export function parseServices(stdout: string): WindowsService[] {
  let raw: { services?: RawService[] | RawService | null };
  try {
    raw = parseJson(stdout);
  } catch {
    throw new Error("Windows did not answer the question about services.");
  }

  return asArray(raw.services).flatMap((item): WindowsService[] =>
    typeof item?.name === "string" && item.name !== ""
      ? [
          {
            name: item.name,
            displayName: item.displayName || item.name,
            processId: typeof item.pid === "number" ? item.pid : 0,
            processStartedAt: item.start == null ? "" : String(item.start),
            startMode: toStartMode(item.startMode, item.delayed),
            isRunning: String(item.state).toLowerCase() !== "stopped",
            hasOwnProcess: String(item.type).toLowerCase() === "own process",
            path: item.path ?? "",
            // Only an explicit "no" from Windows opens a service up.
            isPartOfWindows: item.windows !== false,
            runningDependents: asArray(item.dependents).filter((name) => typeof name === "string" && name !== ""),
          },
        ]
      : [],
  );
}

/**
 * The service that keeps a process alive: the one running in the process itself or in its
 * nearest ancestor. `startedAtById` holds the creation times the process list showed: a
 * service whose process was created at another time sits in a process that merely reused
 * the id, and is not the one. When a process hosts several services there is no telling
 * which one it is, so the first is returned marked as sharing its process.
 */
export function pickOwningService(
  services: WindowsService[],
  ancestry: number[],
  startedAtById: Map<number, string | undefined> = new Map(),
): WindowsService | undefined {
  for (const processId of ancestry) {
    const listedStart = startedAtById.get(processId);
    const hosted = services.filter(
      (service) =>
        service.processId === processId &&
        service.isRunning &&
        !(listedStart && service.processStartedAt && listedStart !== service.processStartedAt),
    );
    if (hosted.length > 0) {
      return hosted.length === 1 ? hosted[0] : { ...hosted[0], hasOwnProcess: false };
    }
  }
  return undefined;
}

export async function findOwningService(
  ancestry: number[],
  startedAtById: Map<number, string | undefined> = new Map(),
  run: ScriptRunner = runPowerShell,
): Promise<WindowsService | undefined> {
  if (ancestry.length === 0) {
    return undefined;
  }
  const { stdout } = await run(buildServiceLookupScript(ancestry));
  return pickOwningService(parseServices(stdout), ancestry, startedAtById);
}

export function getServiceControl(service: WindowsService): ServiceControl {
  if (!service.hasOwnProcess) {
    return "shared-process";
  }
  if (service.path === "" || service.isPartOfWindows) {
    return "part-of-windows";
  }
  if (!SCRIPTABLE_SERVICE_NAME.test(service.name)) {
    return "unsupported-name";
  }
  return service.runningDependents.length > 0 ? "needed-by-others" : "allowed";
}

const SC_START_VALUES: Record<ServiceStartMode, string | undefined> = {
  Automatic: "auto",
  Delayed: "delayed-auto",
  Manual: "demand",
  Disabled: "disabled",
  Other: undefined,
};

/** A service that was disabled, or set up in a way `sc` cannot express, comes back as manual. */
export function getRestoreMode(restoreTo: ServiceStartMode): ServiceStartMode {
  return restoreTo === "Disabled" || restoreTo === "Other" ? "Manual" : restoreTo;
}

/**
 * What runs with administrator rights. Before it changes anything it checks, against what
 * Windows reports at that moment, that the service is still the one that was confirmed
 * (same executable), still runs in a process of its own outside the Windows folder, and
 * that no running service depends on it. It never forces a stop, so Windows itself refuses
 * when a dependent service has started in the meantime. It stops at the first step that
 * fails and says which one through its exit code.
 *
 * `restoreTo` is the start mode a service had before it was disabled; enabling puts it
 * back and starts the service.
 */
export function buildServiceControlScript(
  target: ServiceTarget,
  action: ServiceAction,
  restoreTo: ServiceStartMode = "Automatic",
): string {
  if (!SCRIPTABLE_SERVICE_NAME.test(target.name)) {
    throw new Error("This service name cannot be used in a command.");
  }
  if (target.pathHash !== undefined && !PATH_HASH.test(target.pathHash)) {
    throw new Error("This service cannot be identified.");
  }
  // The name is written into the script exactly once, as a single-quoted literal, and used
  // through $name from there on. Service names may contain `$` and parentheses, which
  // PowerShell expands, and runs, inside a double-quoted string; in single quotes it does
  // not, and the allowed characters cannot end the literal.
  const configure = (mode: ServiceStartMode) =>
    `& (Join-Path $env:SystemRoot 'System32\\sc.exe') config $name start= ${SC_START_VALUES[mode] ?? "demand"} | Out-Null
  if ($LASTEXITCODE -ne 0) { exit ${EXIT.configFailed} }`;
  const stop = `try { Stop-Service -Name $name -NoWait } catch { exit ${EXIT.stopRefused} }`;
  const refuseWhenNeeded = `if (@((Get-Service -Name $name).DependentServices | Where-Object { [string]$_.Status -ne 'Stopped' }).Count -gt 0) { exit ${EXIT.neededByOthers} }`;

  const steps =
    action === "stop"
      ? [refuseWhenNeeded, stop]
      : action === "disable"
        ? [refuseWhenNeeded, configure("Disabled"), stop]
        : [
            `if ([string]$service.StartMode -ne 'Disabled') { exit ${EXIT.alreadyEnabled} }`,
            configure(getRestoreMode(restoreTo)),
            `try { Start-Service -Name $name } catch { exit ${EXIT.startFailed} }`,
          ];
  const sameExecutable = target.pathHash
    ? `
  $sha = New-Object System.Security.Cryptography.SHA256Managed
  $hash = -join ($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes([string]$service.PathName)) | ForEach-Object { $_.ToString('x2') })
  if ($hash -ne '${target.pathHash}') { exit ${EXIT.changed} }`
    : "";

  return `$ErrorActionPreference = 'Stop'
${TEST_PART_OF_WINDOWS}
try {
  $name = '${target.name}'
  $service = Get-CimInstance Win32_Service -Filter ('Name = ''' + $name + '''') -Property Name,ServiceType,PathName,StartMode
  if (-not $service) { exit ${EXIT.gone} }${sameExecutable}
  if ([string]$service.ServiceType -ne 'Own Process' -or (Test-PartOfWindows ([string]$service.PathName))) { exit ${EXIT.changed} }
  ${steps.join("\n  ")}
  exit 0
} catch { exit ${EXIT.failed} }
`;
}

export type ServiceStatus = {
  name: string;
  exists: boolean;
  startMode: ServiceStartMode;
  isRunning: boolean;
};

/**
 * Reports how services are set up now. The names come in the environment, separated by
 * "|". With `waitForStopMs` it first gives the first of them that long to stop.
 */
export function buildServiceStatusScript(waitForStopMs = 0): string {
  return `
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch { }
$names = @(([string]$env:${SERVICE_VARIABLE}).Split('|') | Where-Object { $_ -match '${SCRIPTABLE_SERVICE_NAME.source}' })
function Read-Service([string]$name) {
  $service = Get-CimInstance Win32_Service -Filter ("Name = '" + $name + "'") -Property Name,State,StartMode,DelayedAutoStart
  if (-not $service) { return @{ name = $name; exists = $false } }
  @{ name = $name; exists = $true; state = [string]$service.State; startMode = [string]$service.StartMode; delayed = ($service.DelayedAutoStart -eq $true) }
}
$deadline = (Get-Date).AddMilliseconds(${Math.max(0, Math.round(waitForStopMs))})
while ($names.Count -gt 0 -and (Get-Date) -lt $deadline) {
  $first = Read-Service $names[0]
  if (-not $first.exists -or $first.state -eq 'Stopped') { break }
  Start-Sleep -Milliseconds 300
}
@{ services = @($names | ForEach-Object { Read-Service $_ }) } | ConvertTo-Json -Compress -Depth 3
`;
}

type RawStatus = { name?: string; exists?: boolean; state?: string; startMode?: string; delayed?: boolean };

export function parseServiceStatuses(stdout: string): ServiceStatus[] {
  let raw: { services?: RawStatus[] | RawStatus | null };
  try {
    raw = parseJson(stdout);
  } catch {
    throw new Error("Windows did not report the state of the service.");
  }
  if (typeof raw !== "object" || raw === null || !("services" in raw)) {
    throw new Error("Windows did not report the state of the service.");
  }

  return asArray(raw.services).flatMap((item): ServiceStatus[] =>
    typeof item?.name === "string" && item.name !== ""
      ? [
          {
            name: item.name,
            exists: item.exists === true,
            startMode: toStartMode(item.startMode, item.delayed),
            isRunning: item.exists === true && String(item.state).toLowerCase() !== "stopped",
          },
        ]
      : [],
  );
}

/** How the given services are set up now. Names that could not be asked about are left out. */
export async function readServiceStatuses(
  names: string[],
  waitForStopMs = 0,
  run: ScriptRunner = runPowerShell,
): Promise<ServiceStatus[]> {
  const askable = names.filter((name) => SCRIPTABLE_SERVICE_NAME.test(name));
  if (askable.length === 0) {
    return [];
  }
  const { stdout } = await run(buildServiceStatusScript(waitForStopMs), { [SERVICE_VARIABLE]: askable.join("|") });
  return parseServiceStatuses(stdout);
}

const REFUSALS: Partial<Record<number, "gone" | "changed" | "needed-by-others" | "already-enabled">> = {
  [EXIT.gone]: "gone",
  [EXIT.changed]: "changed",
  [EXIT.neededByOthers]: "needed-by-others",
  [EXIT.alreadyEnabled]: "already-enabled",
};
/** The elevated script ran and stopped at a step; what became of the service is read afterwards. */
const RAN = new Set<number>([
  0,
  EXIT.configFailed,
  EXIT.stopRefused,
  EXIT.startFailed,
  EXIT.failed,
  ELEVATED_TIMEOUT_EXIT_CODE,
]);

/**
 * Stops, disables or enables a service after the user approved it in the Windows
 * administrator prompt. Whether it worked is read from the service's state afterwards, not
 * from what the commands returned: `done` means the start mode (or, for a stop, the state)
 * is exactly what was asked for, and `isRunning` says separately whether it runs.
 */
export async function controlService(
  target: ServiceTarget,
  action: ServiceAction,
  restoreTo: ServiceStartMode = "Automatic",
  run: ScriptRunner = runPowerShell,
): Promise<ServiceControlResult> {
  const script = buildServiceControlScript(target, action, restoreTo);
  const { exitCode } = await run(wrapInElevation(script, ELEVATED_TIMEOUT_MS[action]));
  if (exitCode === ELEVATION_DECLINED_EXIT_CODE) {
    return { outcome: "cancelled" };
  }
  const refusal = REFUSALS[exitCode];
  if (refusal) {
    return { outcome: "refused", reason: refusal };
  }
  if (!RAN.has(exitCode)) {
    throw new Error("The administrator prompt could not be opened.");
  }

  // Only a stop that was really issued is worth waiting for.
  const waitMs = exitCode === 0 && action !== "enable" ? STOP_TIMEOUT_MS : 0;
  const [status] = await readServiceStatuses([target.name], waitMs, run);
  if (!status) {
    throw new Error("Windows did not report the state of the service.");
  }
  if (!status.exists) {
    return { outcome: "refused", reason: "gone" };
  }

  const done =
    action === "stop"
      ? !status.isRunning
      : action === "disable"
        ? status.startMode === "Disabled"
        : status.startMode === getRestoreMode(restoreTo);
  return { outcome: done ? "done" : "unchanged", startMode: status.startMode, isRunning: status.isRunning };
}
