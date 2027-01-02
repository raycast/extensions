import type { Tool } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { getClient } from "../lib/automatio";
import type { Task } from "../lib/client";

const WAIT_MS = 30_000;

type Input = {
  /**
   * What the agent should do, in plain words, with everything it needs to know: it does not see this conversation.
   * Say what the result should look like, for example "a table with name, price and link".
   */
  goal: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Run this task in Automatio? It uses credits of your account.",
  info: [{ name: "Task", value: input.goal }],
});

export default async function (input: Input) {
  const client = getClient();
  const started = await client.startTask({ goal: input.goal, requestId: randomUUID() });
  let latest: Task = started;
  await client
    .followTask(started.jobId, {
      signal: AbortSignal.timeout(WAIT_MS),
      onTask: (task) => {
        latest = task;
      },
    })
    // The task did start: its ID is the answer, whatever went wrong while waiting for it.
    .catch(() => undefined);
  if (latest.status === "running") {
    return {
      taskId: started.jobId,
      status: latest.status,
      note: "The task is still running. Its result will be in the My Tasks command.",
    };
  }
  return { taskId: started.jobId, status: latest.status, result: latest.result, creditsSpent: latest.creditsSpent };
}
