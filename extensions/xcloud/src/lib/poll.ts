import { ApiError } from "./api";

export type PollOptions = { intervalMs?: number; timeoutMs?: number };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The work was started, but its status can no longer be read. It may be running, done or failed. */
export class UnconfirmedError extends Error {
  constructor(readonly reason: ApiError) {
    super(reason.message);
    this.name = "UnconfirmedError";
  }
}

/**
 * Reads until `isDone`. Returns undefined when the work is still running after `timeoutMs`. Throws
 * UnconfirmedError when xCloud refuses the read (4xx), or when the last read before the end failed.
 */
export async function poll<T>(
  read: () => Promise<T>,
  isDone: (value: T) => boolean,
  { intervalMs = 5_000, timeoutMs = 5 * 60_000 }: PollOptions = {},
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  let lastError: ApiError | undefined;
  while (Date.now() < deadline) {
    await wait(intervalMs);
    try {
      const value = await read();
      if (isDone(value)) return value;
      lastError = undefined;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const refused = error.status >= 400 && error.status < 500 && error.status !== 429;
      if (refused) throw new UnconfirmedError(error);
      lastError = error;
    }
  }
  if (lastError) throw new UnconfirmedError(lastError);
  return undefined;
}

const FINAL_TASK_STATUSES = ["finished", "failed", "timeout", "killed"];
export const isTaskDone = (task: { status: string }) => FINAL_TASK_STATUSES.includes(task.status);
