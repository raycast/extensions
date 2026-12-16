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

  function mainProcess(proc: Proc): Proc {
    const parent = byPid.get(proc.parentPid);
    const isSameApp =
      parent &&
      parent !== proc &&
      parent.name === proc.name &&
      parent.description === proc.description &&
      parent.started <= proc.started; // otherwise the parent closed and its PID was reused
    return isSameApp ? mainProcess(parent) : proc;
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

/** Returns the error of each process that couldn't be killed. */
export function killAll(pids: number[]) {
  const errors: string[] = [];
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGKILL");
    } catch (error) {
      // ESRCH: already closed, as most processes of an app do when the main one is killed
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
  }
  return errors;
}
