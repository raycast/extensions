import { ApiError } from "./api";

export type PollOptions = { intervalMs?: number; timeoutMs?: number };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reads until `isDone`, or returns undefined when time runs out. A dropped connection, a server
 * error or a rate limit does not stop the work on xCloud, so only a refusal (4xx) ends it early.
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
      const temporary =
        error instanceof ApiError && (error.status === 0 || error.status === 429 || error.status >= 500);
      if (!temporary) throw error;
    }
  }
  return undefined;
}

const FINAL_TASK_STATUSES = ["finished", "failed", "timeout", "killed"];
export const isTaskDone = (task: { status: string }) => FINAL_TASK_STATUSES.includes(task.status);
