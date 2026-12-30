import path from "node:path";
import { pauseQueuedForSite, pumpQueue } from "../lib/jobs/client.js";
import { blockedSiteOf } from "./run-job.js";

/** How long a worker on its way out after a crash may spend moving the queue before it exits anyway. */
export const CRASH_PUMP_MS = 5000;

/**
 * How the worker leaves, whichever way its job ended: it moves the queue first. Its slot is free now, and with
 * Raycast closed nobody else would start the next waiting job. A run that ended with a site block held the site's
 * waiting jobs before it wrote its result (see runJob); a worker that crashed or whose run failed cannot know it got
 * that far, so it holds them again when its result says the site refused. `exit` ends the process.
 */
export function workerExit(o: {
  dir: string;
  log: (error: unknown) => void;
  exit: (code: number) => void;
  crashPumpMs?: number;
}): { leave: (code: number, held: boolean) => Promise<void>; fail: (error: unknown) => void } {
  let leaving = false;
  let crashTimer: ReturnType<typeof setTimeout> | undefined;

  const pumpBeforeExit = async (held: boolean) => {
    const root = path.dirname(path.resolve(o.dir));
    if (!held) {
      try {
        const site = blockedSiteOf(o.dir);
        if (site) await pauseQueuedForSite(root, site);
      } catch (error) {
        o.log(error);
      }
    }
    // pumpQueue never throws; the catch is for anything around it.
    try {
      await pumpQueue({ jobsRoot: root });
    } catch (error) {
      o.log(error);
    }
  };

  /** Hold and pump once, then exit with `code`. `held`: the run itself held a blocked site's waiting jobs. */
  const leave = async (code: number, held: boolean) => {
    if (leaving) return;
    leaving = true;
    await pumpBeforeExit(held);
    if (crashTimer) clearTimeout(crashTimer);
    o.exit(code);
  };

  /**
   * A crash: logged, then the queue is moved as on any way out, but bounded in time, since the worker is in a state
   * nobody planned for. Never throws. A crash while the worker is already leaving lets that finish, within the bound.
   */
  const fail = (error: unknown) => {
    o.log(error);
    if (!crashTimer) {
      crashTimer = setTimeout(() => o.exit(2), o.crashPumpMs ?? CRASH_PUMP_MS);
      crashTimer.unref?.();
    }
    leave(2, false).catch(() => o.exit(2));
  };

  return { leave, fail };
}
