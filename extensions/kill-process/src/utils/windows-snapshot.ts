import { execFile } from "child_process";
import { cpus } from "os";
import { normalizeWindowsPath } from "./platform";

/**
 * Everything the process list needs on Windows, read in a single PowerShell run.
 *
 * Starting PowerShell costs about a second on its own, so one run per refresh that returns
 * the process table, CPU times and window state is much cheaper than a run per question.
 */
export type WindowsSnapshot = {
  /** When the snapshot was taken, in milliseconds. Only differences between readings are used. */
  takenAt: number;
  processes: WindowsSnapshotProcess[];
  /** Processes that own at least one visible top-level window. */
  windowProcessIds: Set<number>;
  /** Processes with a window that Windows reports as hung and that does not answer messages. */
  notRespondingProcessIds: Set<number>;
  /** GPU counters at the time of the snapshot. Missing when Windows does not provide them. */
  gpu?: GpuReading;
  /** CPU times read at the start of the same run. Present when `baselineMs` was given. */
  baseline?: CpuReading;
  /** GPU counters read at the start of the same run. */
  gpuBaseline?: GpuReading;
};

/** The CPU time every process had used at one moment. Two of them give CPU usage. */
export type CpuReading = {
  takenAt: number;
  processes: Pick<WindowsSnapshotProcess, "id" | "name" | "cpuTime" | "startedAt">[];
};

export type WindowsSnapshotProcess = {
  id: number;
  parentId: number;
  name: string;
  /** Working set in KiB, the unit the rest of the extension uses. */
  mem: number;
  path: string;
  /** Kernel plus user time the process has used since it started, in 100 ns units. */
  cpuTime: number;
  /**
   * When the process was created, as an opaque token (empty when Windows does not say).
   * Together with the id it names one process for good: ids are handed out again after a
   * process exits, creation times are not.
   */
  startedAt: string;
};

/**
 * How long every GPU engine has been busy in total, per process. Like CPU time, it only
 * becomes a usage percentage when two readings are compared.
 */
export type GpuReading = {
  /** Time of the reading in 100 ns units. */
  takenAt: number;
  /**
   * Busy time in 100 ns units by engine, named like
   * `pid_1234_luid_0x0_0x1_phys_0_eng_0_engtype_3D`. Engines that were never used are left out.
   */
  engines: Map<string, number>;
};

export type WindowsSnapshotOptions = {
  /**
   * Read the CPU and GPU counters twice in this run, at least this many milliseconds apart,
   * so that usage is known from the first snapshot on. Later snapshots compare against the
   * one before and do not need it.
   */
  baselineMs?: number;
};

const EXEC_OPTIONS = { maxBuffer: 20 * 1024 * 1024, windowsHide: true };

/**
 * dwm.exe owns the "ghost" window Windows draws over a hung application, and that window
 * reports itself as hung. Killing dwm because another app froze would be the wrong fix.
 */
const NEVER_NOT_RESPONDING = new Set(["dwm"]);

/**
 * A window counts as not responding when Windows has flagged it as hung (no message pumped
 * for 5 seconds) and it also fails to answer WM_NULL. Either test alone gives false alarms:
 * the hung flag stays set on some busy but usable applications, and the message test flags
 * suspended Store apps and blocks for 5 seconds on a window that froze a moment ago. The
 * message is only sent to windows that are already flagged, so it returns at once.
 */
const WINDOW_SCAN_SOURCE = `
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class KillProcessWindows {
  delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hWnd, uint command);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint message, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);
  public static string[] Scan() {
    var hungByProcess = new Dictionary<uint, bool>();
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd) || GetWindow(hWnd, 4) != IntPtr.Zero) return true;
      uint processId;
      GetWindowThreadProcessId(hWnd, out processId);
      bool hung = false;
      if (IsHungAppWindow(hWnd)) {
        IntPtr result;
        hung = SendMessageTimeout(hWnd, 0, IntPtr.Zero, IntPtr.Zero, 2, 200, out result) == IntPtr.Zero;
      }
      bool known;
      hungByProcess.TryGetValue(processId, out known);
      hungByProcess[processId] = known || hung;
      return true;
    }, IntPtr.Zero);
    var rows = new List<string>();
    foreach (var entry in hungByProcess) rows.Add(entry.Key + ":" + (entry.Value ? 1 : 0));
    return rows.ToArray();
  }
}
`;

/**
 * Every optional part is wrapped in try/catch: the process table must still arrive when
 * Add-Type is blocked (antivirus, Constrained Language Mode) or the GPU counters are missing.
 * The mandatory part sticks to cmdlets and core types for the same reason; names, units and
 * timestamps are tidied up after parsing instead of with .NET calls here.
 *
 * GPU usage comes from the raw counters, which is one quick read. The formatted counters
 * would give a percentage directly, but they sample for about a second on every read.
 */
export function buildSnapshotScript(options: WindowsSnapshotOptions = {}): string {
  const baselineMs = Math.round(options.baselineMs ?? 0);
  const readBaseline =
    baselineMs > 0
      ? `
$baselineProcesses = @(Get-CimInstance Win32_Process -Property ProcessId,Name,KernelModeTime,UserModeTime,CreationDate |
  Where-Object { $_.ProcessId -ne 0 } |
  ForEach-Object {
    @{
      pid = $_.ProcessId
      name = $_.Name
      time = $_.KernelModeTime + $_.UserModeTime
      start = Get-Start $_
    }
  })
$baselineAt = Get-Now
$baseline = @{ t = $baselineAt; p = $baselineProcesses }
$gpuBaseline = Read-Gpu`
      : "";
  // The window scan sits between the two readings and usually fills the gap.
  const waitForBaseline =
    baselineMs > 0
      ? `
$remaining = ${baselineMs} - (([long](Get-Now) - [long]$baselineAt) / 10000)
if ($remaining -gt 0) { Start-Sleep -Milliseconds $remaining }`
      : "";

  return `
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch { }
function Get-Now { [string](Get-Date).ToUniversalTime().Ticks }
function Get-Start($process) {
  if ($process.CreationDate) { [string]$process.CreationDate.ToUniversalTime().Ticks } else { '' }
}
function Read-Gpu {
  try {
    $rows = @(Get-CimInstance Win32_PerfRawData_GPUPerformanceCounters_GPUEngine -Property Name,UtilizationPercentage,Timestamp_Sys100NS -ErrorAction Stop)
    if ($rows.Count -eq 0) { return $null }
    @{
      t = [string]$rows[0].Timestamp_Sys100NS
      e = @($rows | Where-Object { $_.UtilizationPercentage -gt 0 } | ForEach-Object { $_.Name + '|' + $_.UtilizationPercentage })
    }
  } catch { $null }
}
$baseline = $null
$gpuBaseline = $null${readBaseline}
$windows = @()
try {
  Add-Type -TypeDefinition @'
${WINDOW_SCAN_SOURCE}
'@
  $windows = @([KillProcessWindows]::Scan())
} catch { $windows = @() }${waitForBaseline}
$processes = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,WorkingSetSize,ExecutablePath,KernelModeTime,UserModeTime,CreationDate |
  Where-Object { $_.ProcessId -ne 0 } |
  ForEach-Object {
    @{
      pid = $_.ProcessId
      ppid = $_.ParentProcessId
      name = $_.Name
      mem = $_.WorkingSetSize
      path = $_.ExecutablePath
      time = $_.KernelModeTime + $_.UserModeTime
      start = Get-Start $_
    }
  })
$takenAt = Get-Now
$gpu = Read-Gpu
@{ t = $takenAt; p = $processes; w = $windows; g = $gpu; b = $baseline; gb = $gpuBaseline } | ConvertTo-Json -Compress -Depth 4
`;
}

type RawSnapshot = {
  t?: string | number;
  p?: RawProcess[] | RawProcess;
  w?: string[] | string;
  g?: RawGpuReading | null;
  b?: { t?: string | number; p?: RawProcess[] | RawProcess } | null;
  gb?: RawGpuReading | null;
};
type RawProcess = {
  pid?: number;
  ppid?: number;
  name?: string;
  mem?: number;
  path?: string | null;
  time?: number;
  start?: string | number | null;
};
type RawGpuReading = { t?: string | number; e?: string[] | string | null };

/** ConvertTo-Json writes a one-element array as a bare value, and an empty one as null. */
function asArray<T>(value: T[] | T | null | undefined): T[] {
  if (value == null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function stripByteOrderMark(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** "chrome.exe" as Windows reports it, "chrome" as the rest of the extension knows it. */
function withoutExtension(fileName: string): string {
  return fileName.replace(/\.[^.]*$/, "") || fileName;
}

/** Timestamps arrive in 100 ns ticks, as text because they are too large for a JSON number. */
function ticksToMilliseconds(ticks: string | number | undefined): number | undefined {
  const value = Number(ticks);
  return ticks === undefined || ticks === "" || !Number.isFinite(value) ? undefined : value / 10_000;
}

export function parseSnapshot(output: string): WindowsSnapshot {
  // Windows PowerShell may still put a byte order mark in front of the first line.
  const raw = JSON.parse(stripByteOrderMark(output).trim()) as RawSnapshot;

  const processes: WindowsSnapshotProcess[] = [];
  const names = new Map<number, string>();
  for (const item of asArray(raw.p)) {
    if (typeof item?.pid !== "number" || !item.name) {
      continue;
    }
    const name = withoutExtension(item.name);
    names.set(item.pid, name);
    processes.push({
      id: item.pid,
      parentId: item.ppid ?? 0,
      name,
      mem: Math.round((item.mem ?? 0) / 1024),
      path: normalizeWindowsPath(item.path ?? ""),
      cpuTime: item.time ?? 0,
      startedAt: String(item.start ?? ""),
    });
  }

  const windowProcessIds = new Set<number>();
  const notRespondingProcessIds = new Set<number>();
  for (const row of asArray(raw.w)) {
    const [idText, hungText] = String(row).split(":");
    const id = Number(idText);
    // A window can outlive the process table read by a few milliseconds, or the other way round.
    if (!Number.isInteger(id) || !names.has(id)) {
      continue;
    }
    windowProcessIds.add(id);
    if (hungText === "1" && !NEVER_NOT_RESPONDING.has((names.get(id) ?? "").toLowerCase())) {
      notRespondingProcessIds.add(id);
    }
  }

  const snapshot: WindowsSnapshot = {
    takenAt: ticksToMilliseconds(raw.t) ?? Date.now(),
    processes,
    windowProcessIds,
    notRespondingProcessIds,
    gpu: parseGpuReading(raw.g),
    gpuBaseline: parseGpuReading(raw.gb),
  };

  const baselineAt = ticksToMilliseconds(raw.b?.t);
  if (raw.b && baselineAt !== undefined) {
    snapshot.baseline = {
      takenAt: baselineAt,
      processes: asArray(raw.b.p).flatMap((item) =>
        typeof item?.pid === "number" && item.name
          ? [
              {
                id: item.pid,
                name: withoutExtension(item.name),
                cpuTime: item.time ?? 0,
                startedAt: String(item.start ?? ""),
              },
            ]
          : [],
      ),
    };
  }
  return snapshot;
}

function parseGpuReading(raw: RawGpuReading | null | undefined): GpuReading | undefined {
  const takenAt = Number(raw?.t);
  if (!raw || !Number.isFinite(takenAt) || takenAt <= 0) {
    return undefined;
  }

  const engines = new Map<string, number>();
  for (const row of asArray(raw.e)) {
    const separator = String(row).lastIndexOf("|");
    const busyTime = Number(String(row).slice(separator + 1));
    if (separator > 0 && Number.isFinite(busyTime)) {
      engines.set(String(row).slice(0, separator), busyTime);
    }
  }
  return { takenAt, engines };
}

/**
 * Turns the busy time of two GPU readings into a usage percentage per process.
 *
 * The counters come as one row per process and engine (3D, video decode, copy, ...). A
 * process is reported at the usage of its busiest engine, which is how Task Manager fills
 * its GPU column; adding the engines up would show more than 100% for a process that
 * renders and decodes video at once.
 */
export function createGpuTracker() {
  let previous: GpuReading | undefined;

  return {
    /** GPU percentage by process id, measured since the previous reading. */
    update(reading: GpuReading): Map<number, number> {
      const usage = new Map<number, number>();
      const elapsed = previous ? reading.takenAt - previous.takenAt : 0;

      if (previous && elapsed > 0) {
        for (const [engine, busyTime] of reading.engines) {
          const id = Number(engine.match(/^pid_(\d+)_/)?.[1]);
          // Engines that have never been used are left out of a reading, and a new process
          // starts counting at zero, so an engine missing from the previous reading had used
          // nothing by then. A counter that went backwards belongs to a reused process id.
          const before = previous.engines.get(engine) ?? 0;
          if (!Number.isInteger(id) || busyTime < before) {
            continue;
          }
          const percent = Math.min(100, Math.round(((busyTime - before) / elapsed) * 1000) / 10);
          if (percent > (usage.get(id) ?? 0)) {
            usage.set(id, percent);
          }
        }
      }

      // Always move on, also when the clock was set back: the next reading then has a
      // baseline it can use, instead of waiting for the clock to catch up.
      previous = reading;
      return usage;
    },
  };
}

type CpuSample = {
  takenAt: number;
  timeByProcess: Map<number, { name: string; cpuTime: number; startedAt: string }>;
};

/** Whether two readings of one process id are the same process, not a later one that got its id. */
function isSameProcess(before: { name: string; startedAt: string }, now: { name: string; startedAt: string }): boolean {
  return before.startedAt || now.startedAt ? before.startedAt === now.startedAt : before.name === now.name;
}

/**
 * Turns the cumulative CPU time of two snapshots into a percentage of the whole machine
 * (all cores busy = 100%), the scale the extension has always shown on Windows.
 *
 * The first reading has nothing to compare against and yields no usage. A snapshot taken
 * with `baselineMs` carries an earlier reading of its own for that.
 */
export function createCpuTracker(coreCount: number = cpus().length) {
  let previous: CpuSample | undefined;
  const cores = Math.max(1, coreCount);

  return {
    /** CPU percentage by process id for this snapshot, measured since the previous one. */
    update(reading: CpuReading): Map<number, number> {
      const current: CpuSample = {
        takenAt: reading.takenAt,
        timeByProcess: new Map(
          reading.processes.map((item) => [
            item.id,
            { name: item.name, cpuTime: item.cpuTime, startedAt: item.startedAt },
          ]),
        ),
      };
      const usage = new Map<number, number>();
      const elapsedMs = previous ? current.takenAt - previous.takenAt : 0;

      if (previous && elapsedMs > 0) {
        // CPU time is in 100 ns units: 10,000 of them per millisecond of one core.
        const available = elapsedMs * 10_000 * cores;
        for (const [id, now] of current.timeByProcess) {
          const before = previous.timeByProcess.get(id);
          // A new process that was given the id of an old one starts from zero.
          if (!before || !isSameProcess(before, now) || now.cpuTime < before.cpuTime) {
            usage.set(id, 0);
            continue;
          }
          const percent = ((now.cpuTime - before.cpuTime) / available) * 100;
          usage.set(id, Math.min(100, Math.round(percent * 10) / 10));
        }
      }

      // Always move on, also when the clock was set back: the next reading then has a
      // baseline it can use, instead of waiting for the clock to catch up.
      previous = current;
      return usage;
    },
    /** Whether there is an earlier reading, so the next one yields usage. */
    hasBaseline(): boolean {
      return previous !== undefined;
    },
  };
}

function encodePowerShellCommand(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

export function fetchWindowsSnapshot(options: WindowsSnapshotOptions = {}): Promise<WindowsSnapshot> {
  const args = ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand"];
  return new Promise((resolve, reject) => {
    execFile(
      "powershell",
      [...args, encodePowerShellCommand(buildSnapshotScript(options))],
      { ...EXEC_OPTIONS, encoding: "utf8" },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        try {
          resolve(parseSnapshot(stdout));
        } catch {
          reject(new Error("Could not read the process list returned by PowerShell."));
        }
      },
    );
  });
}
