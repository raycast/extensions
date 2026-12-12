import { describeFailure, type Runner } from "./exec.ts";

/**
 * One launchd request, its result and wall time. Only status and timing enter local
 * statistics.
 */
export type ServiceStep = {
  label: string;
  ok: boolean;
  durationMs: number;
  detail?: string;
};
/**
 * A full run refreshes the three services. An interface run invalidates the UI while
 * reusing recently restarted agents.
 */
export type RefreshMode = "full" | "interface";

/**
 * Allow a second of margin beyond the 10-second minimum runtime observed on
 * macOS. Only a successful full refresh starts this window. A burst cannot extend it.
 */
export const FULL_REFRESH_INTERVAL_MS = 11_000;

/**
 * Validate the cached completion time and reject clock rollback, corruption and expired
 * windows.
 */
export function canReuseRefresh(
  completed: string | undefined,
  now: number,
): boolean {
  if (!completed) return false;
  const stamp = Number(completed);
  return (
    Number.isSafeInteger(stamp) &&
    stamp > 0 &&
    now >= stamp &&
    now - stamp < FULL_REFRESH_INTERVAL_MS
  );
}

/** A skipped refresh is distinct from a failed or partial sequence of service requests. */
export type ServicesOutcome =
  | { status: "skipped" }
  /** `refreshed` is true only when every step succeeded. */
  | {
      status: "ran";
      mode: RefreshMode;
      refreshed: boolean;
      steps: ServiceStep[];
    };

/** Fixed executable and argument vector for one per-user launchd label. */
type ServiceCommand = { label: string; file: string; args: string[] };

/** Generous: killing the command early would not stop launchd anyway. */
const SERVICE_TIMEOUT_MS = 10_000;

/**
 * The refresh that makes Notification Center drop what it holds in memory.
 * It restarts launchd agents only: it never opens the Notification Center
 * panel and needs no Accessibility permission.
 */
export function serviceCommands(uid: number): ServiceCommand[] {
  return [
    {
      label: "com.apple.notificationcenterui.agent",
      file: "/bin/launchctl",
      args: [
        "kickstart",
        "-k",
        `gui/${uid}/com.apple.notificationcenterui.agent`,
      ],
    },
    {
      label: "com.apple.UserNotificationCenterAgent",
      file: "/bin/launchctl",
      args: [
        "kickstart",
        "-k",
        `gui/${uid}/com.apple.UserNotificationCenterAgent`,
      ],
    },
    {
      label: "com.apple.usernoted",
      file: "/bin/launchctl",
      args: ["kill", "SIGTERM", `gui/${uid}/com.apple.usernoted`],
    },
  ];
}

/** Steps run in order; a failed step never stops the ones after it. */
export async function refreshNotificationServices(options: {
  runner: Runner;
  uid: number;
  mode: RefreshMode;
}): Promise<ServicesOutcome> {
  const steps: ServiceStep[] = [];
  const commands = serviceCommands(options.uid);
  for (const command of options.mode === "interface"
    ? commands.slice(0, 1)
    : commands) {
    const start = performance.now();
    let detail: string | undefined;
    try {
      const result = await options.runner(command.file, command.args, {
        timeoutMs: SERVICE_TIMEOUT_MS,
      });
      if (result.code !== 0) detail = describeFailure(result, command.file);
    } catch {
      detail = "Failed to run the refresh command.";
    }
    steps.push({
      label: command.label,
      ok: detail === undefined,
      durationMs: Math.round(performance.now() - start),
      detail,
    });
  }
  return {
    status: "ran",
    mode: options.mode,
    refreshed: steps.every((step) => step.ok),
    steps,
  };
}
