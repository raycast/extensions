import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import os from "os";
import { createInterface } from "readline";

export interface Proc {
  pid: number;
  parentPid: number;
  started: number; // ms
  name: string;
  description?: string; // the app's name, such as "Visual Studio Code" for Code.exe
  cpu: number;
  mem: number;
}

export interface Sample {
  time: number; // ms
  rows: (Omit<Proc, "cpu" | "mem"> & { cpuTime: number; memory: number })[]; // cpuTime in 100 ns units
}

// One PowerShell answers every read: a line on stdin asks for a sample, "--" ends it.
// It exits by itself when stdin closes, even if the extension is killed.
// NtQuerySystemInformation reads every process in one call, including those of other users, and is
// many times faster than WMI. It also gives the private memory, so the processes of an app can be
// added up without counting the memory they share more than once. The offsets are those of
// SYSTEM_PROCESS_INFORMATION in 64-bit Windows.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class ProcessReader {
  [DllImport("ntdll.dll")]
  static extern int NtQuerySystemInformation(int type, IntPtr buffer, int size, out int needed);
  [DllImport("kernel32.dll")]
  static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll")]
  static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern bool QueryFullProcessImageName(IntPtr handle, int flags, StringBuilder path, ref int size);

  static readonly Dictionary<string, string> descriptions = new Dictionary<string, string>();

  static string Describe(int pid) {
    IntPtr handle = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
    if (handle == IntPtr.Zero) return "";
    var buffer = new StringBuilder(1024);
    int length = buffer.Capacity;
    bool found = QueryFullProcessImageName(handle, 0, buffer, ref length);
    CloseHandle(handle);
    if (!found) return "";

    string path = buffer.ToString(), description;
    if (!descriptions.TryGetValue(path, out description)) {
      try { description = FileVersionInfo.GetVersionInfo(path).FileDescription ?? ""; } catch { description = ""; }
      descriptions[path] = description = description.Replace("\\r", " ").Replace("\\n", " ").Trim();
    }
    return description;
  }

  public static void Run() {
    var output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
    int size = 1 << 20, needed;
    IntPtr buffer = Marshal.AllocHGlobal(size);
    while (Console.In.ReadLine() != null) {
      int status;
      while ((status = NtQuerySystemInformation(5, buffer, size, out needed)) == unchecked((int)0xC0000004)) {
        size = needed + (1 << 16);
        buffer = Marshal.ReAllocHGlobal(buffer, (IntPtr)size);
      }
      if (status != 0) throw new Exception("NtQuerySystemInformation failed: " + status);

      for (IntPtr row = buffer; ; row += Marshal.ReadInt32(row)) {
        int pid = (int)Marshal.ReadInt64(row, 80);
        if (pid != 0) { // 0 is System Idle Process: unused CPU, not a process
          output.Write(string.Join("|", new object[] {
            pid,
            Marshal.ReadInt64(row, 88), // parent PID
            Marshal.ReadInt64(row, 32) / 10000, // start time
            Marshal.ReadInt64(row, 40) + Marshal.ReadInt64(row, 48), // user + kernel time
            Marshal.ReadInt64(row, 8), // private working set
            Marshal.PtrToStringUni(Marshal.ReadIntPtr(row, 64), Marshal.ReadInt16(row, 56) / 2), // name
            Describe(pid)
          }) + "\\n");
        }
        if (Marshal.ReadInt32(row) == 0) break;
      }
      output.Write("--\\n");
      output.Flush();
    }
  }
}
'@
[ProcessReader]::Run()`;

export function createWindowsProcessReader() {
  let child: ChildProcessWithoutNullStreams | undefined;
  let previous: Sample | undefined;
  let stopped = false;

  function sample(): Promise<Sample> {
    return new Promise((resolve, reject) => {
      if (!child) {
        child = spawn("powershell.exe", ["-NoProfile", "-NoLogo", "-NonInteractive", "-Command", SCRIPT], {
          windowsHide: true,
        });
        child.stdin.on("error", () => {}); // reported by the write callback below
      }
      const current = child;
      const lines: string[] = [];
      const output = createInterface({ input: current.stdout });

      const cleanUp = () => {
        output.close();
        current.off("error", fail).off("exit", fail);
      };
      const fail = (reason: unknown) => {
        cleanUp();
        if (child === current) child = undefined; // the next read starts a new one
        reject(reason instanceof Error ? reason : new Error("PowerShell closed unexpectedly"));
      };

      output.on("line", (line) => {
        if (line !== "--") {
          lines.push(line);
          return;
        }
        cleanUp();
        resolve({ time: performance.now(), rows: parseRows(lines) });
      });
      current.on("error", fail).on("exit", fail);
      current.stdin.write("\n", (error) => error && fail(error));
    });
  }

  return {
    async read(): Promise<Proc[]> {
      if (!previous) {
        // CPU time is counted since each process started: current usage needs two samples.
        previous = await sample();
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (stopped) return [];
      }
      const next = await sample();
      const procs = computeProcs(previous, next, os.cpus().length, os.totalmem());
      previous = next;
      return procs;
    },
    stop() {
      stopped = true;
      child?.stdin.end();
    },
  };
}

export function parseRows(lines: string[]): Sample["rows"] {
  return lines.map((line) => {
    const [pid, parentPid, started, cpuTime, memory, name, ...description] = line.split("|");
    return {
      pid: Number(pid),
      parentPid: Number(parentPid),
      started: Number(started),
      cpuTime: Number(cpuTime),
      memory: Number(memory),
      name,
      description: description.join("|") || undefined,
    };
  });
}

export function computeProcs(previous: Sample, next: Sample, cores: number, totalMemory: number): Proc[] {
  const before = new Map(previous.rows.map((row) => [row.pid, row]));
  const available = (next.time - previous.time) * 10_000 * cores;

  return next.rows.map(({ cpuTime, memory, ...row }) => {
    const old = before.get(row.pid);
    // Windows reuses PIDs: only the same start time means the same process.
    const used = old?.started === row.started ? cpuTime - old.cpuTime : cpuTime;
    return { ...row, cpu: Math.min(100, (used / available) * 100), mem: (memory / totalMemory) * 100 };
  });
}
