import type { Proc } from "./windows-processes";

/** An app's main process, with the CPU and memory of all its processes added up. */
export interface App extends Proc {
  pids: number[]; // main process first
}

/**
 * Joins each process to its parent while both belong to the same app. Grouping by name alone would
 * join processes that only share a program, such as every svchost.exe, which aren't safe to kill together.
 */
export function groupByApp(procs: Proc[]): App[] {
  const byPid = new Map(procs.map((proc) => [proc.pid, proc]));

  const mains = new Map<Proc, Proc>();

  function mainProcess(proc: Proc): Proc {
    const path = [proc];
    const position = new Map([[proc, 0]]);
    for (;;) {
      const parent = byPid.get(proc.parentPid);
      const isSameApp =
        parent &&
        parent.name === proc.name &&
        parent.description === proc.description &&
        parent.started <= proc.started; // otherwise the parent closed and its PID was reused
      if (!isSameApp) return remember(path, proc);
      const known = mains.get(parent);
      if (known) return remember(path, known);

      // A reused PID can make a cycle when start times are equal or unknown, as on macOS. Every
      // process of the cycle then takes the one with the lowest PID, so they all join one app.
      const cycleStart = position.get(parent);
      if (cycleStart !== undefined) {
        return remember(
          path,
          path.slice(cycleStart).reduce((a, b) => (a.pid < b.pid ? a : b)),
        );
      }
      position.set(parent, path.length);
      path.push(parent);
      proc = parent;
    }
  }

  function remember(path: Proc[], main: Proc) {
    for (const proc of path) mains.set(proc, main);
    return main;
  }

  const apps = new Map<number, App>();
  for (const proc of procs) {
    const main = mainProcess(proc);
    const app = apps.get(main.pid) ?? { ...main, cpu: 0, mem: 0, pids: [main.pid] };
    app.cpu += proc.cpu;
    app.mem += proc.mem;
    if (proc !== main) app.pids.push(proc.pid);
    apps.set(main.pid, app);
  }
  return [...apps.values()];
}

/** Kills every process it can, and then throws the first error, if any. */
export function killAll(pids: number[]) {
  const errors: unknown[] = [];
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGKILL");
    } catch (error) {
      // ESRCH: already closed, as most processes of an app do when the main one is killed
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") errors.push(error);
    }
  }
  if (errors.length > 0) throw errors[0];
}
