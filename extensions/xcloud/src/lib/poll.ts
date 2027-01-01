import { ApiError } from "./api";

export type PollOptions = { intervalMs?: number; timeoutMs?: number };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reads until `isDone`. Returns undefined when the result stays unknown: time ran out, or xCloud
 * refuses the read (4xx). The work goes on there either way, so that is never a failure.
 */
export async function poll<T>(
  read: () => Promise<T>,
  isDone: (value: T) => boolean,
  { intervalMs = 5_000, timeoutMs = 5 * 60_000 }: PollOptions = {},
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await wait(intervalMs);
    try {
      const value = await read();
      if (isDone(value)) return value;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const refused = error.status >= 400 && error.status < 500 && error.status !== 429;
      if (refused) return undefined;
    }
  }
  return undefined;
}

const FINAL_TASK_STATUSES = ["finished", "failed", "timeout", "killed"];
export const isTaskDone = (task: { status: string }) => FINAL_TASK_STATUSES.includes(task.status);
