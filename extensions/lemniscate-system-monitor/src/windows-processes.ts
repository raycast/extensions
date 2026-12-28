import os from "os";
import { describe_files, read_processes } from "rust:../rust";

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

export function createWindowsProcessReader() {
  const descriptions = new Map<string, string>(); // by path
  let previous: Sample | undefined;

  async function sample(): Promise<Sample> {
    const processes = await read_processes();
    const time = performance.now();

    const newPaths = [...new Set(processes.map(({ path }) => path))].filter((path) => path && !descriptions.has(path));
    if (newPaths.length > 0) {
      const found = await describe_files(newPaths);
      newPaths.forEach((path, i) => descriptions.set(path, found[i]));
    }

    return {
      time,
      rows: processes.map(({ pid, parent_pid, started, cpu_time, memory, name, path }) => ({
        pid,
        parentPid: parent_pid,
        started,
        cpuTime: cpu_time,
        memory,
        name,
        description: descriptions.get(path) || undefined,
      })),
    };
  }

  return async function read(): Promise<Proc[]> {
    if (!previous) {
      // CPU time is counted since each process started: current usage needs two samples.
      previous = await sample();
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    const next = await sample();
    const procs = computeProcs(previous, next, os.cpus().length, os.totalmem());
    previous = next;
    return procs;
  };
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
