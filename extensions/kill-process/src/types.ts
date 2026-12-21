export type Process = {
  id: number;
  pid: number;
  cpu: number;
  mem: number;
  type: "prefPane" | "app" | "binary" | "aggregatedApp";
  path: string;
  processName: string;
  appName: string | undefined;
  childProcessCount?: number;
  childProcessIds?: number[];
  /**
   * macOS grouped rows: the part of `childProcessIds` that Kill and Restart end. A group also
   * holds processes that are only responsible to the app, such as commands started in a
   * terminal, and those stay running. Unset means every child is ended.
   */
  killChildProcessIds?: number[];
  /** macOS grouped rows: the grouped processes themselves, so a search can reach into the group. */
  childProcesses?: Omit<Process, "childProcesses">[];
  /**
   * Windows only: when the process was created, as an opaque token. Process ids are reused
   * after a process exits; id and creation time together name one process for good.
   */
  startedAt?: string;
  /** Windows only: the process has a window that has stopped answering. */
  isNotResponding?: boolean;
  /** Windows only: GPU usage in percent. Unset when the system has no GPU counters. */
  gpu?: number;
  /** macOS only: responsible owner process ID from responsibility_get_pid_responsible_for_pid. */
  responsiblePid?: number;
};
