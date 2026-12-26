import { LusorError, type Lusor, type LusorClient } from "@lusor/sdk";
import { createClient, isTaskId, redactText, requestError, workspaceKey } from "../lusor";
import { formatTaskOutputForClipboard, parseTaskEvents, taskTitles, type TaskStep } from "../task-format";

export type CheckTaskInput = {
  /** The Lusor task ID returned by run-task or shown in Control Phone. */
  taskId: string;
};

export type TaskStepSummary = {
  index: number;
  label: string;
  status: TaskStep["status"];
  preview?: string;
};

export type CheckTaskResult = {
  taskId: string;
  status: Lusor.AgentTaskStatus["status"];
  statusLabel: string;
  prompt?: string;
  deviceId?: string;
  creditsUsed?: number;
  stepsCount: number;
  steps: TaskStepSummary[];
  summary: string;
  output: string;
  error?: string;
  taskUrl: string;
};

export function buildTaskCheckResult(params: {
  taskId: string;
  task: Lusor.AgentTaskStatus;
  events: readonly Lusor.SessionEvent[];
  secret?: string;
}): CheckTaskResult {
  const secret = params.secret ?? workspaceKey();
  const { taskId, task, events } = params;
  const timeline = parseTaskEvents(events, secret);
  const statusLabel = taskTitles[task.status];
  const output = formatTaskOutputForClipboard({ task, timeline, secret });
  const steps: TaskStepSummary[] = timeline.steps.map((step) => ({
    index: step.index,
    label: redactText(step.label, secret),
    status: step.status,
    ...(step.preview ? { preview: redactText(step.preview, secret) } : {}),
  }));

  const errorText =
    task.status === "failed"
      ? typeof task.error === "string" && task.error.trim()
        ? redactText(task.error.trim(), secret)
        : task.error != null
          ? redactText(JSON.stringify(task.error), secret)
          : "The task failed without returning a reason."
      : undefined;

  let summary: string;
  switch (task.status) {
    case "completed":
      summary = timeline.doneResult?.summary
        ? redactText(timeline.doneResult.summary, secret)
        : output || "Task completed.";
      break;
    case "failed":
      summary = errorText ?? "Task failed.";
      break;
    case "cancelled":
      summary = "Task stopped before it finished.";
      break;
    case "awaiting_human":
      summary = "Task is waiting for human input in Lusor.";
      break;
    case "processing":
      summary = timeline.activeNext
        ? `Task is running. Next: ${redactText(timeline.activeNext, secret)}`
        : "Task is still running.";
      break;
    default: {
      const _exhaustive: never = task.status;
      summary = _exhaustive;
    }
  }

  return {
    taskId,
    status: task.status,
    statusLabel,
    ...(timeline.prompt ? { prompt: redactText(timeline.prompt, secret) } : {}),
    ...(timeline.deviceId ? { deviceId: timeline.deviceId } : {}),
    ...(task.creditsUsed !== undefined ? { creditsUsed: task.creditsUsed } : {}),
    stepsCount: steps.length,
    steps,
    summary,
    output,
    ...(errorText ? { error: errorText } : {}),
    taskUrl: `https://app.lusor.ai/session/${encodeURIComponent(taskId)}`,
  };
}

export async function checkTaskWithClient(
  client: Pick<LusorClient, "getAgentStatus" | "session">,
  input: CheckTaskInput,
  secret = workspaceKey(),
): Promise<CheckTaskResult> {
  const taskId = input.taskId.trim();
  if (!isTaskId(taskId)) {
    throw new Error("Provide a valid Lusor taskId.");
  }

  try {
    const task = await client.getAgentStatus({ id: taskId, expiresIn: 300 });
    let events: Lusor.SessionEvent[] = [];
    try {
      const response = await client.session(taskId).events({});
      if (Array.isArray(response.data)) events = response.data;
    } catch {
      events = [];
    }
    return buildTaskCheckResult({ taskId, task, events, secret });
  } catch (error) {
    if (error instanceof LusorError) {
      throw new Error(redactText(requestError(error, "Couldn't read the task from Lusor."), secret));
    }
    if (error instanceof Error) {
      throw new Error(redactText(error.message, secret));
    }
    throw new Error("Couldn't read the task from Lusor.");
  }
}

/**
 * Check the status, steps, and formatted result of an existing Lusor phone task by task ID.
 */
export default async function checkTask(input: CheckTaskInput): Promise<CheckTaskResult> {
  const client = createClient();
  if (!client) {
    throw new Error("Add your Lusor Workspace API Key in Raycast extension preferences.");
  }
  return checkTaskWithClient(client, input);
}
