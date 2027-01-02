import { LusorError, type Lusor, type LusorClient } from "@lusor/sdk";
import { Action, type Tool } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { sleep } from "../interact";
import { createClient, isConfirmedStartRejection, isTaskId, redactText, requestError, workspaceKey } from "../lusor";
import { isActiveTaskStatus } from "../task-format";
import { buildTaskCheckResult } from "./check-task";

const RUN_TASK_POLL_INTERVAL_MS = 2000;
const RUN_TASK_WAIT_MS = 45000;

export type RunTaskInput = {
  /** The phone ID returned by list-phones. */
  phoneId: string;
  /** Natural-language instruction for what to do on the phone. Do not include passwords or API keys. */
  prompt: string;
};

export type RunTaskResult = {
  taskId: string;
  phoneId: string;
  status: Lusor.AgentTaskStatus["status"];
  statusLabel: string;
  creditsUsed?: number;
  stepsCount: number;
  summary: string;
  output: string;
  error?: string;
  taskUrl: string;
};

export async function buildRunTaskConfirmation(
  input: RunTaskInput,
  client: Pick<LusorClient, "devices"> | null,
  secret = workspaceKey(),
) {
  const phoneId = input.phoneId.trim();
  const safePrompt = redactText(input.prompt.trim(), secret);
  let phoneLabel = phoneId;

  if (client && isTaskId(phoneId)) {
    try {
      const devices = await client.devices.list({});
      const match = devices.find((device) => device.id === phoneId);
      const name = match?.name?.trim();
      if (name) {
        phoneLabel = `${redactText(name, secret)} (${phoneId})`;
      }
    } catch {
      phoneLabel = phoneId;
    }
  }

  return {
    style: Action.Style.Regular,
    message: "Run this task on your phone? Tasks use workspace credits and act on the live phone.",
    info: [
      { name: "Phone", value: phoneLabel || "Unknown phone" },
      { name: "Task", value: safePrompt || "(empty prompt)" },
    ],
  };
}

export const confirmation: Tool.Confirmation<RunTaskInput> = async (input) =>
  buildRunTaskConfirmation(input, createClient(), workspaceKey());

export async function runTaskWithClient(
  client: Pick<LusorClient, "startAgent" | "getAgentStatus" | "session">,
  input: RunTaskInput,
  options?: { secret?: string; waitMs?: number; pollIntervalMs?: number },
): Promise<RunTaskResult> {
  const secret = options?.secret ?? workspaceKey();
  const phoneId = input.phoneId.trim();
  const prompt = input.prompt.trim();

  if (!isTaskId(phoneId)) {
    throw new Error("Provide a valid phoneId from list-phones.");
  }
  if (!prompt) {
    throw new Error("Describe what you want Lusor to do on the phone.");
  }
  if (prompt.length > 8192) {
    throw new Error("Use 8,192 characters or fewer for the task prompt.");
  }
  if (secret && prompt.includes(secret)) {
    throw new Error("Remove the workspace API key from the task prompt.");
  }

  let taskId: string;
  try {
    const started = await client.startAgent({
      device: phoneId,
      prompt,
      "Idempotency-Key": randomUUID(),
      expiresIn: 300,
    });
    if (!isTaskId(started.id)) {
      throw new Error("Lusor didn't return a task ID.");
    }
    taskId = started.id;
  } catch (error) {
    const fallback = isConfirmedStartRejection(error)
      ? "Couldn't start the task. Check your phone and prompt, then try again."
      : "Check Lusor before sending another task. The request may have reached your phone.";
    if (error instanceof LusorError) {
      throw new Error(redactText(requestError(error, fallback), secret));
    }
    if (error instanceof Error) {
      throw new Error(redactText(error.message, secret));
    }
    throw new Error(fallback);
  }

  const taskUrl = `https://app.lusor.ai/session/${encodeURIComponent(taskId)}`;
  const waitMs = options?.waitMs ?? RUN_TASK_WAIT_MS;
  const pollIntervalMs = options?.pollIntervalMs ?? RUN_TASK_POLL_INTERVAL_MS;
  const deadline = Date.now() + waitMs;
  let latestStatus: Lusor.AgentTaskStatus | undefined;

  for (;;) {
    try {
      latestStatus = await client.getAgentStatus({ id: taskId, expiresIn: 300 });
      if (!isActiveTaskStatus(latestStatus.status) || latestStatus.status === "awaiting_human") {
        break;
      }
    } catch {
      break;
    }

    if (Date.now() + pollIntervalMs > deadline) {
      break;
    }
    await sleep(pollIntervalMs, undefined);
  }

  if (!latestStatus) {
    return {
      taskId,
      phoneId,
      status: "processing",
      statusLabel: "Queued or running",
      stepsCount: 0,
      summary: "Task started. Call check-task with this taskId to check its progress.",
      output: "",
      taskUrl,
    };
  }

  let events: Lusor.SessionEvent[] = [];
  try {
    const response = await client.session(taskId).events({});
    if (Array.isArray(response.data)) events = response.data;
  } catch {
    events = [];
  }

  const checked = buildTaskCheckResult({ taskId, task: latestStatus, events, secret });
  const stillRunningNote =
    checked.status === "processing"
      ? `${checked.summary} Call check-task with taskId "${taskId}" to check again.`
      : checked.summary;

  return {
    taskId: checked.taskId,
    phoneId: checked.deviceId ?? phoneId,
    status: checked.status,
    statusLabel: checked.statusLabel,
    ...(checked.creditsUsed !== undefined ? { creditsUsed: checked.creditsUsed } : {}),
    stepsCount: checked.stepsCount,
    summary: stillRunningNote,
    output: checked.output,
    ...(checked.error ? { error: checked.error } : {}),
    taskUrl: checked.taskUrl,
  };
}

/**
 * Run a natural-language task on a connected Lusor phone after user confirmation.
 */
export default async function runTask(input: RunTaskInput): Promise<RunTaskResult> {
  const client = createClient();
  if (!client) {
    throw new Error("Add your Lusor Workspace API Key in Raycast extension preferences.");
  }
  return runTaskWithClient(client, input);
}
