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
