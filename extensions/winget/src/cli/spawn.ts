/**
 * WinGet process execution.
 *
 * winget is spawned directly with an argv array — no cmd.exe wrapper, no
 * escaping. Verified live (winget 1.28): output to pipes is clean UTF-8 on
 * every code path including CJK names (no `chcp 65001` needed), and exit
 * codes come through unchanged as HRESULTs. A cmd.exe wrapper would also
 * silently drop empty arguments, which `search -q ""` requires.
 *
 * The extension worker's environment is a strict allow-list missing variables
 * winget and installers may rely on (LOCALAPPDATA, APPDATA, USERPROFILE,
 * SystemRoot, ComSpec, PATHEXT, TMP) — children inherit it, so we repair the
 * env at spawn time.
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";

import { CancelledError, PORTABLE_UNINSTALL_FAILED, WingetNotFoundError } from "./errors";
import {
  type BatchUpgradeRawResult,
  type BatchUpgradeResult,
  type BatchUpgradeTarget,
  type ExecutorResult,
  type SpawnWingetOptions,
} from "./types";

/**
 * Report (not kill) a watched operation that produces no output for this long.
 * Big installers (Visual Studio) legitimately go silent for 10+ minutes, and
 * killing winget would not stop the vendor installer it spawned anyway — the
 * user's remedy for a genuinely stuck run is Cancel Operation.
 */
const SILENCE_REPORT_AFTER_MS = 5 * 60 * 1000;
const SILENCE_CHECK_INTERVAL_MS = 30_000;

/**
 * Maximum concurrently running winget QUERY processes (mutations are globally
 * locked). 3 lets the mutable-slice refresh (list + upgrade + pin list) run
 * fully parallel; details prefetch is sequential and shares the budget.
 */
const QUERY_CONCURRENCY = 3;

let configuredWingetPath: string | null = null;

/** Set from the `wingetPath` preference at command entry; null = "winget" on PATH. */
function configureWingetPath(path: string | null | undefined): void {
  configuredWingetPath = path?.trim() ? path.trim() : null;
}

function wingetExecutable(): string {
  return configuredWingetPath ?? "winget";
}

/** Children inherit the worker's stripped env; restore what Windows tools expect. */
function repairedChildEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  const home = env.USERPROFILE ?? homedir();
  env.USERPROFILE ??= home;
  env.HOMEDRIVE ??= home.slice(0, 2);
  env.HOMEPATH ??= home.slice(2);
  env.LOCALAPPDATA ??= join(home, "AppData", "Local");
  env.APPDATA ??= join(home, "AppData", "Roaming");
  env.SystemRoot ??= "C:\\Windows";
  env.windir ??= env.SystemRoot;
  env.ComSpec ??= join(env.SystemRoot, "System32", "cmd.exe");
  env.PATHEXT ??= ".COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC";
  env.TMP ??= env.TEMP ?? join(env.LOCALAPPDATA, "Temp");
  env.TEMP ??= env.TMP;
  return env;
}

/** Tiny semaphore so detail fetches/refreshes don't stampede winget. */
let activeQueries = 0;
const queryQueue: Array<() => void> = [];

async function withQuerySlot<T>(fn: () => Promise<T>): Promise<T> {
  // Loop, don't assume: a woken waiter must re-check the limit (several
  // waiters can be woken across releases that interleave with new arrivals).
  while (activeQueries >= QUERY_CONCURRENCY) {
    await new Promise<void>((resolve) => queryQueue.push(resolve));
  }
  activeQueries++;
  try {
    return await fn();
  } finally {
    activeQueries--;
    queryQueue.shift()?.();
  }
}

/** Run winget and collect output. See SpawnWingetOptions for behavior switches. */
async function runWinget(args: string[], options: SpawnWingetOptions = {}): Promise<ExecutorResult> {
  if (options.signal?.aborted) {
    throw new CancelledError();
  }

  const child = spawn(wingetExecutable(), args, {
    windowsHide: true,
    env: repairedChildEnv(),
  });

  return new Promise<ExecutorResult>((resolve, reject) => {
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    const stdoutDecoder = new StringDecoder("utf-8");
    const stderrDecoder = new StringDecoder("utf-8");
    let settled = false;
    let killedByUs: "abort" | "timeout" | null = null;
    let lastActivity = Date.now();
    let timeoutId: NodeJS.Timeout | undefined;
    let silenceCheckId: NodeJS.Timeout | undefined;
    let abortHandler: (() => void) | undefined;

    const cleanup = () => {
      if (timeoutId) clearTimeout(timeoutId);
      if (silenceCheckId) clearInterval(silenceCheckId);
      if (abortHandler) options.signal?.removeEventListener("abort", abortHandler);
    };
    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };

    child.once("spawn", () => {
      if (typeof child.pid === "number") {
        options.onSpawn?.(child.pid);
      }
    });

    if (options.signal) {
      abortHandler = () => {
        killedByUs = "abort";
        child.kill();
      };
      options.signal.addEventListener("abort", abortHandler, { once: true });
    }

    if (options.timeout) {
      timeoutId = setTimeout(() => {
        if (killedByUs) {
          return; // an abort is already in flight; don't reclassify it
        }
        killedByUs = "timeout";
        child.kill();
        settle(() => reject(new Error(`WinGet command timed out after ${options.timeout}ms`)));
      }, options.timeout);
    }

    if (options.onSilence) {
      // Advisory only, at most once per additional silent minute; the counter
      // re-arms when output resumes.
      let reportedMinutes = 0;
      silenceCheckId = setInterval(() => {
        const silentMs = Date.now() - lastActivity;
        if (silentMs < SILENCE_REPORT_AFTER_MS) {
          reportedMinutes = 0;
          return;
        }
        const minutes = Math.floor(silentMs / 60_000);
        if (minutes > reportedMinutes) {
          reportedMinutes = minutes;
          options.onSilence?.(minutes);
        }
      }, SILENCE_CHECK_INTERVAL_MS);
    }

    child.stdout?.on("data", (chunk: Buffer) => {
      lastActivity = Date.now();
      stdoutChunks.push(chunk);
      options.onStdout?.(stdoutDecoder.write(chunk));
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      lastActivity = Date.now();
      stderrChunks.push(chunk);
      options.onStderr?.(stderrDecoder.write(chunk));
    });

    child.on("close", (code) => {
      if (killedByUs === "abort" || options.signal?.aborted) {
        settle(() => reject(new CancelledError()));
        return;
      }
      if (killedByUs === "timeout") {
        return; // already rejected
      }
      settle(() =>
        resolve({
          stdout: filterLoadingAnimation(Buffer.concat(stdoutChunks).toString("utf-8")),
          stderr: Buffer.concat(stderrChunks).toString("utf-8"),
          exitCode: code ?? 1,
        }),
      );
    });

    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        settle(() => reject(new WingetNotFoundError(wingetExecutable())));
        return;
      }
      settle(() => reject(error));
    });
  });
}

/** ERROR_CANCELLED: the user declined the UAC prompt. */
const UAC_DECLINED_EXIT_CODE = 1223;

/**
 * Run winget elevated via ShellExecute's RunAs verb (UAC prompt), through a
 * PowerShell Start-Process wrapper. The elevation boundary makes the child's
 * stdio unreachable, so there is no output, no progress, and no cancellation —
 * only the exit code, forwarded by the wrapper. The elevated PID is echoed
 * before waiting so the lock's orphan detection still covers the child. A
 * declined UAC prompt exits with UAC_DECLINED_EXIT_CODE.
 */
async function runWingetElevated(
  args: string[],
  options: { onSpawn?: (pid: number) => void } = {},
): Promise<ExecutorResult> {
  // Escape element-wise for PowerShell's single-quoted strings; arguments
  // with whitespace additionally get embedded double quotes because
  // Start-Process joins -ArgumentList with plain spaces.
  const psArgs = args
    .map((arg) => {
      const escaped = arg.replace(/'/g, "''");
      return /\s/.test(arg) ? `'"${escaped}"'` : `'${escaped}'`;
    })
    .join(", ");
  const executable = wingetExecutable().replace(/'/g, "''");
  const script = [
    "$ErrorActionPreference = 'Stop'",
    `try { $p = Start-Process -FilePath '${executable}' -ArgumentList @(${psArgs}) -Verb RunAs -WindowStyle Hidden -PassThru } catch { exit ${UAC_DECLINED_EXIT_CODE} }`,
    "Write-Output ('ELEVATED_PID=' + $p.Id)",
    "$p.WaitForExit()",
    "exit $p.ExitCode",
  ].join("; ");

  // Absolute path: the worker's PATH cannot be relied on for System32 tools.
  const env = repairedChildEnv();
  const powershell = join(env.SystemRoot!, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const child = spawn(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true,
    env,
  });

  return new Promise<ExecutorResult>((resolve, reject) => {
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let pidReported = false;

    child.stdout?.on("data", (chunk: Buffer) => {
      stdoutChunks.push(chunk);
      if (!pidReported) {
        const match = Buffer.concat(stdoutChunks)
          .toString("utf-8")
          .match(/ELEVATED_PID=(\d+)/);
        if (match) {
          pidReported = true;
          options.onSpawn?.(Number.parseInt(match[1]!, 10));
        }
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderrChunks.push(chunk);
    });

    child.on("close", (code) => {
      // Wrapper stdout is only the PID echo — winget's output never crosses
      // the elevation boundary, so the interpreter sees an empty transcript.
      resolve({
        stdout: "",
        stderr: Buffer.concat(stderrChunks).toString("utf-8"),
        exitCode: code ?? 1,
      });
    });
    child.on("error", (error) => {
      reject(error);
    });
  });
}

/**
 * Filter WinGet loading-animation noise from final output. Every rule here
 * corresponds to a real output artifact:
 * - spinner frames are CR-overwritten segments sharing a physical line with real
 *   content → keep the LAST non-empty `\r` segment of each line;
 * - leading `\` `/` `|` spinner frames glued before real text are stripped
 *   (`-` excluded: it starts real rows like separators);
 * - lines of only progress-bar block characters/spinner chars are dropped;
 * - table separator lines (20+ dashes) are protected;
 * - the "Updating all sources" preamble is dropped.
 */
function filterLoadingAnimation(output: string): string {
  const withCRHandled = output
    .split(/\r?\n/)
    .map((line) => {
      if (line.includes("\r")) {
        const parts = line.split("\r");
        for (let i = parts.length - 1; i >= 0; i--) {
          const part = parts[i];
          if (part && part.trim().length > 0) {
            return part;
          }
        }
        return parts[parts.length - 1] ?? "";
      }
      return line;
    })
    .join("\n");

  const lines = withCRHandled.split(/\n/);
  const filtered = lines
    .map((line) => {
      if (/^[\s]*-{20,}/.test(line)) {
        return line;
      }

      let cleaned = line;
      while (/^[\s]*[\\/|][\s]+/.test(cleaned)) {
        const match = cleaned.match(/^[\s]*[\\/|][\s]+/);
        if (match && match[0].length < cleaned.length) {
          cleaned = cleaned.slice(match[0].length);
        } else {
          break;
        }
      }
      return cleaned;
    })
    .filter((line) => {
      if (/^-+$/.test(line.trim())) {
        return true;
      }
      const withoutProgressChars = line.replace(/[█▒▐▌▞▝\s\\/|-]/g, "");
      if (withoutProgressChars.length === 0) {
        return false;
      }
      if (/^Updating all sources/i.test(line.trim())) {
        return false;
      }
      const withoutSpinnerAndSpace = line.replace(/[\s]/g, "");
      if (withoutSpinnerAndSpace.length <= 1 && /^[\\/\-|]?$/.test(withoutSpinnerAndSpace)) {
        return false;
      }
      return line.trim().length > 0;
    });
  return filtered.join("\n");
}

const BATCH_EVENT_POLL_MS = 250;
const PORTABLE_UNINSTALL_FAILED_SIGNED = PORTABLE_UNINSTALL_FAILED | 0;

function escapePowershellSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
}

interface ElevatedBatchScriptConfig {
  manifestPath: string;
  expectedManifestSha256: string;
  ownerPid?: number;
}

interface BatchUpgradeManifest {
  winget: string;
  flags: string[];
  eventsFile: string;
  logsDir: string;
  stopFile: string;
  items: Array<{
    index: number;
    id: string;
    source: string;
  }>;
}

type BatchEvent =
  | { type: "batch_started" }
  | { type: "starting"; index: number }
  | { type: "pid"; index: number; pid: number }
  | { type: "done"; index: number; exitCode: number; usedForce?: boolean; logFile?: string }
  | { type: "cancelled"; index: number };

interface SpawnElevatedBatchOptions {
  flags: string[];
  signal?: AbortSignal;
  onHelperPid?: (pid: number | null) => void;
  onChildPid?: (pid: number | null) => void;
  onPackageStart?: (index: number) => void | Promise<void>;
  onPackageResult?: (index: number, result: BatchUpgradeRawResult) => void | Promise<void>;
}

/**
 * PowerShell 5.1 runner passed via `-EncodedCommand` under UAC elevation.
 * Verifies the on-disk JSON manifest's SHA-256 digest against the immutable
 * hash passed across the elevation boundary before reading any targets or
 * executable path, stops between packages if `stopFile` appears or the owner
 * worker exits, retries transient 1618 busy locks and modified-portable
 * `--force` prompts, and appends JSONL progress events across elevation.
 */
function buildElevatedUpgradeBatchScript(config: ElevatedBatchScriptConfig): string {
  const escapedManifestPath = escapePowershellSingleQuoted(config.manifestPath);
  const escapedExpectedSha256 = escapePowershellSingleQuoted(config.expectedManifestSha256.toLowerCase());
  const ownerPid = config.ownerPid && config.ownerPid > 0 ? Math.trunc(config.ownerPid) : 0;

  return [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "$utf8NoBom = New-Object System.Text.UTF8Encoding($false)",
    `$ManifestPath = '${escapedManifestPath}'`,
    `$ExpectedManifestSha256 = '${escapedExpectedSha256}'`,
    `$OwnerPid = ${ownerPid}`,
    "$manifestBytes = [System.IO.File]::ReadAllBytes($ManifestPath)",
    "$sha256 = [System.Security.Cryptography.SHA256]::Create()",
    "try {",
    "  $actualSha256 = ([System.BitConverter]::ToString($sha256.ComputeHash($manifestBytes)) -replace '-', '').ToLowerInvariant()",
    "} finally {",
    "  $sha256.Dispose()",
    "}",
    "if ($actualSha256 -ne $ExpectedManifestSha256) {",
    "  throw 'Batch manifest integrity check failed.'",
    "}",
    "$manifest = ([System.Text.Encoding]::UTF8.GetString($manifestBytes)) | ConvertFrom-Json",
    "function Test-BatchShouldStop {",
    "  if (Test-Path -LiteralPath $manifest.stopFile) { return $true }",
    "  if ($OwnerPid -gt 0 -and $null -eq (Get-Process -Id $OwnerPid -ErrorAction SilentlyContinue)) { return $true }",
    "  return $false",
    "}",
    "function Write-BatchEvent([hashtable]$Payload) {",
    '  $line = ($Payload | ConvertTo-Json -Compress) + "`n"',
    "  for ($try = 0; $try -lt 5; $try++) {",
    "    try {",
    "      [System.IO.File]::AppendAllText($manifest.eventsFile, $line, $utf8NoBom)",
    "      return",
    "    } catch {",
    "      Start-Sleep -Milliseconds 50",
    "    }",
    "  }",
    "}",
    "function Format-WinArg([string]$Arg) {",
    `  if ([string]::IsNullOrEmpty($Arg)) { return '""' }`,
    `  if ($Arg -notmatch '[\\s"]') { return $Arg }`,
    "  $sb = New-Object System.Text.StringBuilder",
    `  [void]$sb.Append('"')`,
    "  $backslashes = 0",
    "  foreach ($ch in $Arg.ToCharArray()) {",
    "    if ($ch -eq '\\') {",
    "      $backslashes++",
    `    } elseif ($ch -eq '"') {`,
    `      [void]$sb.Append(('\\' * ($backslashes * 2 + 1)) + '"')`,
    "      $backslashes = 0",
    "    } else {",
    "      if ($backslashes -gt 0) {",
    "        [void]$sb.Append(('\\' * $backslashes))",
    "        $backslashes = 0",
    "      }",
    "      [void]$sb.Append($ch)",
    "    }",
    "  }",
    "  if ($backslashes -gt 0) {",
    "    [void]$sb.Append(('\\' * ($backslashes * 2)))",
    "  }",
    `  [void]$sb.Append('"')`,
    "  return $sb.ToString()",
    "}",
    "function Invoke-WingetItem([string]$Exe, [string[]]$ArgList, [int]$Index) {",
    "  $psi = New-Object System.Diagnostics.ProcessStartInfo",
    "  $psi.FileName = $Exe",
    "  $psi.Arguments = (($ArgList | ForEach-Object { Format-WinArg $_ }) -join ' ')",
    "  $psi.UseShellExecute = $false",
    "  $psi.CreateNoWindow = $true",
    "  $psi.RedirectStandardOutput = $true",
    "  $psi.RedirectStandardError = $true",
    "  $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8",
    "  $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8",
    "  $proc = New-Object System.Diagnostics.Process",
    "  $proc.StartInfo = $psi",
    "  [void]$proc.Start()",
    "  Write-BatchEvent @{ type = 'pid'; index = $Index; pid = $proc.Id }",
    "  $outTask = $proc.StandardOutput.ReadToEndAsync()",
    "  $errTask = $proc.StandardError.ReadToEndAsync()",
    "  $proc.WaitForExit()",
    "  $stdout = $outTask.GetAwaiter().GetResult()",
    "  $stderr = $errTask.GetAwaiter().GetResult()",
    '  $combined = if ([string]::IsNullOrEmpty($stderr)) { $stdout } else { $stdout + "`n" + $stderr }',
    "  return @{ exitCode = [int]$proc.ExitCode; output = $combined }",
    "}",
    "Write-BatchEvent @{ type = 'batch_started' }",
    "foreach ($item in $manifest.items) {",
    "  if (Test-BatchShouldStop) {",
    "    Write-BatchEvent @{ type = 'cancelled'; index = [int]$item.index }",
    "    break",
    "  }",
    "  $idx = [int]$item.index",
    "  Write-BatchEvent @{ type = 'starting'; index = $idx }",
    "  $baseArgs = @('upgrade', '--exact', '--id', [string]$item.id) + @($manifest.flags) + @('--source', [string]$item.source)",
    "  $res = Invoke-WingetItem $manifest.winget $baseArgs $idx",
    "  if ($res.exitCode -eq 1618 -or $res.output -match 'Installer failed with exit code:?\\s*1618\\b') {",
    "    for ($s = 0; $s -lt 30; $s++) {",
    "      if (Test-BatchShouldStop) { break }",
    "      Start-Sleep -Seconds 1",
    "    }",
    "    if (-not (Test-BatchShouldStop)) {",
    "      $res = Invoke-WingetItem $manifest.winget $baseArgs $idx",
    "    }",
    "  }",
    "  $usedForce = $false",
    `  if ($res.exitCode -eq ${PORTABLE_UNINSTALL_FAILED_SIGNED} -or ($res.output -match 'portable package' -and $res.output -match 'modified')) {`,
    "    $usedForce = $true",
    "    $forceArgs = $baseArgs + @('--force')",
    "    $res = Invoke-WingetItem $manifest.winget $forceArgs $idx",
    "  }",
    '  $logFile = Join-Path $manifest.logsDir ("pkg-" + $idx + ".log")',
    "  [System.IO.File]::WriteAllText($logFile, [string]$res.output, $utf8NoBom)",
    "  Write-BatchEvent @{ type = 'done'; index = $idx; exitCode = [int]$res.exitCode; usedForce = $usedForce; logFile = $logFile }",
    "}",
    "exit 0",
  ].join("\r\n");
}

function parseBatchEventLines(raw: string, processedCount: number): { events: BatchEvent[]; nextCount: number } {
  const lines = raw.split(/\r?\n/);
  // Keep any incomplete final line (without trailing newline) for the next poll.
  const completeCount = raw.endsWith("\n") ? lines.length - 1 : Math.max(0, lines.length - 1);
  if (completeCount <= processedCount) {
    return { events: [], nextCount: processedCount };
  }
  const events: BatchEvent[] = [];
  for (let i = processedCount; i < completeCount; i++) {
    const line = lines[i]?.trim();
    if (!line) continue;
    try {
      events.push(JSON.parse(line) as BatchEvent);
    } catch {
      // Ignore malformed line
    }
  }
  return { events, nextCount: completeCount };
}

/**
 * Run all targets in a single elevated PowerShell process (one UAC prompt).
 * Streams per-package start, winget PID, and stdout/exit-code results via
 * JSONL events while keeping `Start-Process -Verb RunAs` hidden.
 */
async function runWingetUpgradeBatchElevated(
  targets: BatchUpgradeTarget[],
  options: SpawnElevatedBatchOptions,
): Promise<BatchUpgradeResult> {
  if (targets.length === 0) {
    return { uacDeclined: false, cancelled: false, completedCount: 0, exitCode: 0 };
  }

  const env = repairedChildEnv();
  const baseTemp = env.TEMP ?? tmpdir();
  const batchDir = mkdtempSync(join(baseTemp, "winget-elevated-"));
  const logsDir = join(batchDir, "logs");
  const eventsFile = join(batchDir, "events.jsonl");
  const stopFile = join(batchDir, "stop.flag");
  const manifestPath = join(batchDir, "manifest.json");

  mkdirSync(logsDir, { recursive: true });
  const manifest: BatchUpgradeManifest = {
    winget: wingetExecutable(),
    flags: options.flags,
    eventsFile,
    logsDir,
    stopFile,
    items: targets.map((t, index) => ({ index, id: t.id, source: t.source })),
  };
  const manifestBytes = Buffer.from(JSON.stringify(manifest), "utf-8");
  const manifestSha256 = createHash("sha256").update(manifestBytes).digest("hex");
  writeFileSync(manifestPath, manifestBytes);

  const runnerScript = buildElevatedUpgradeBatchScript({
    manifestPath,
    expectedManifestSha256: manifestSha256,
    ownerPid: process.pid,
  });
  const encodedRunner = Buffer.from(runnerScript, "utf16le").toString("base64");

  const powershell = join(env.SystemRoot!, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const escapedPs = escapePowershellSingleQuoted(powershell);
  // Passing fixed helper code via `-EncodedCommand` avoids executing a writable
  // `.ps1` file or passing paths containing spaces through `-ArgumentList`.
  const launcherCommand = [
    "$ErrorActionPreference = 'Stop'",
    `try { $p = Start-Process -FilePath '${escapedPs}' -ArgumentList @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', '${encodedRunner}') -Verb RunAs -WindowStyle Hidden -PassThru } catch { exit ${UAC_DECLINED_EXIT_CODE} }`,
    "Write-Output ('ELEVATED_PID=' + $p.Id)",
    "$p.WaitForExit()",
    "exit $p.ExitCode",
  ].join("; ");

  let processedLineCount = 0;
  let batchStarted = false;
  let batchCancelled = false;
  let completedCount = 0;
  let callbackError: unknown = null;
  let stopRequested = false;
  let eventQueue = Promise.resolve();

  const requestBatchStop = () => {
    if (stopRequested) return;
    stopRequested = true;
    try {
      writeFileSync(stopFile, "stop", "utf-8");
    } catch {
      // batchDir may already be gone
    }
  };

  const recordCallbackFailure = (error: unknown) => {
    if (callbackError === null) {
      callbackError = error;
    }
    requestBatchStop();
  };

  const invokeChildPid = (pid: number | null) => {
    try {
      options.onChildPid?.(pid);
    } catch (error) {
      recordCallbackFailure(error);
    }
  };

  const invokeHelperPid = (pid: number | null) => {
    try {
      options.onHelperPid?.(pid);
    } catch (error) {
      recordCallbackFailure(error);
    }
  };

  const flushEvents = (): Promise<void> => {
    eventQueue = eventQueue
      .then(async () => {
        let raw = "";
        try {
          raw = readFileSync(eventsFile, "utf-8");
        } catch {
          return;
        }
        const { events, nextCount } = parseBatchEventLines(raw, processedLineCount);
        processedLineCount = nextCount;
        for (const event of events) {
          switch (event.type) {
            case "batch_started":
              batchStarted = true;
              break;
            case "starting":
              if (callbackError === null) {
                try {
                  await options.onPackageStart?.(event.index);
                } catch (error) {
                  recordCallbackFailure(error);
                }
              }
              break;
            case "pid":
              invokeChildPid(event.pid);
              break;
            case "done": {
              invokeChildPid(null);
              completedCount++;
              if (callbackError === null) {
                let logText = "";
                if (event.logFile) {
                  try {
                    logText = readFileSync(event.logFile, "utf-8");
                  } catch {
                    logText = "";
                  }
                }
                try {
                  await options.onPackageResult?.(event.index, {
                    exitCode: event.exitCode,
                    stdout: filterLoadingAnimation(logText),
                    usedForce: event.usedForce,
                  });
                } catch (error) {
                  recordCallbackFailure(error);
                }
              }
              break;
            }
            case "cancelled":
              batchCancelled = true;
              break;
          }
        }
      })
      .catch((error) => {
        recordCallbackFailure(error);
      });
    return eventQueue;
  };

  let abortHandler: (() => void) | undefined;
  if (options.signal) {
    abortHandler = requestBatchStop;
    if (options.signal.aborted) {
      abortHandler();
    } else {
      options.signal.addEventListener("abort", abortHandler, { once: true });
    }
  }

  try {
    const exitCode = await new Promise<number>((resolve, reject) => {
      const child = spawn(powershell, ["-NoProfile", "-NonInteractive", "-Command", launcherCommand], {
        windowsHide: true,
        env,
      });
      const stdoutChunks: Buffer[] = [];
      let helperPidReported = false;
      child.stdout?.on("data", (chunk: Buffer) => {
        stdoutChunks.push(chunk);
        if (!helperPidReported) {
          const match = Buffer.concat(stdoutChunks)
            .toString("utf-8")
            .match(/ELEVATED_PID=(\d+)/);
          if (match) {
            helperPidReported = true;
            invokeHelperPid(Number.parseInt(match[1]!, 10));
          }
        }
      });

      const pollTimer = setInterval(() => {
        void flushEvents();
      }, BATCH_EVENT_POLL_MS);

      child.on("close", (code) => {
        clearInterval(pollTimer);
        resolve(code ?? 1);
      });
      child.on("error", (error) => {
        clearInterval(pollTimer);
        reject(error);
      });
    });

    await flushEvents();
    invokeChildPid(null);
    invokeHelperPid(null);

    if (callbackError !== null) {
      throw callbackError;
    }

    if (!batchStarted && completedCount === 0 && exitCode === UAC_DECLINED_EXIT_CODE) {
      return { uacDeclined: true, cancelled: false, completedCount: 0, exitCode };
    }
    return {
      uacDeclined: false,
      cancelled: batchCancelled || Boolean(options.signal?.aborted),
      completedCount,
      exitCode,
    };
  } finally {
    try {
      options.onChildPid?.(null);
    } catch {
      // Best-effort PID cleanup
    }
    try {
      options.onHelperPid?.(null);
    } catch {
      // Best-effort PID cleanup
    }
    if (abortHandler) {
      options.signal?.removeEventListener("abort", abortHandler);
    }
    try {
      rmSync(batchDir, { recursive: true, force: true });
    } catch {
      // Best-effort temp cleanup
    }
  }
}

export {
  buildElevatedUpgradeBatchScript,
  parseBatchEventLines,
  configureWingetPath,
  filterLoadingAnimation,
  repairedChildEnv,
  runWinget,
  runWingetElevated,
  runWingetUpgradeBatchElevated,
  UAC_DECLINED_EXIT_CODE,
  withQuerySlot,
};
