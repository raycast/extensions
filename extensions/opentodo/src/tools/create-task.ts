import { Tool } from "@raycast/api";
import { getOpenTodoClient } from "../api/instance";
import type { EnergyLevel, TaskPriority } from "../api/types";
import { requireWritableText, safeText } from "../lib/e2ee";
import { executeQuickAdd } from "../lib/quick-add";
import { WorkspacePartitioner, getWriteWorkspaceId } from "../lib/workspaces";
import { resolveToolWorkspace } from "./get-workspaces";

type Input = {
  /** Natural language task line (e.g. "Buy milk tomorrow 5pm p2 #Groceries @errands") or plain title */
  text: string;
  /** Optional Markdown description */
  description?: string;
  /** Optional workspace name or ID. Defaults to active workspace. */
  workspace?: string;
  /** Optional explicit due date YYYY-MM-DD */
  dueDate?: string;
  /** Optional hard deadline YYYY-MM-DD */
  deadline?: string;
  /** Optional start date in YYYY-MM-DD or "someday". */
  start?: string;
  /** Start time in 24-hour HH:MM for a dated start. */
  startTime?: string;
  /** Optional priority 1 (highest) to 4 (lowest) */
  priority?: number;
  /** Optional energy level: deep, medium, low */
  energy?: EnergyLevel;
  /** Optional time sector (YYYY-Www, YYYY-MM, YYYY-Qn) */
  sector?: string;
  /** Optional estimate in minutes */
  estimateMinutes?: number;
  /** Set true to bypass NLP parsing and create with exact structured fields */
  rawTitle?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Create OpenTodo task "${safeText(input.text)}"${input.workspace ? ` in workspace ${safeText(input.workspace)}` : ""}?`,
});

export default async function createTaskTool(input: Input) {
  if (input.startTime && (!input.start || input.start === "someday")) {
    throw new Error("Provide a start date when setting a start time.");
  }
  const client = getOpenTodoClient();
  const [me, workspaces, projects, labels] = await Promise.all([
    client.getMe(),
    client.listWorkspaces(),
    client.listProjects(),
    client.listLabels(),
  ]);

  requireWritableText(me);
  const targetWs = await resolveToolWorkspace(workspaces, input.workspace);
  const partitioner = new WorkspacePartitioner(workspaces, projects, []);
  const wsId = targetWs.id;

  if (
    !input.rawTitle &&
    !input.dueDate &&
    !input.deadline &&
    !input.start &&
    !input.priority &&
    !input.energy &&
    !input.sector &&
    !input.estimateMinutes
  ) {
    const res = await executeQuickAdd(client, {
      line: input.text,
      description: input.description,
      workspace: targetWs,
      workspaceProjects: partitioner
        .filterProjects(projects, wsId)
        .filter((p) => !p.deleted_at),
      workspaceLabels: partitioner
        .filterLabels(labels, wsId)
        .filter((l) => !l.deleted_at),
      dayPartsEnabled: Boolean(me?.day_parts),
    });
    return {
      id: res.task.id,
      title: safeText(res.task.title),
      workspace: safeText(targetWs.name),
      reused: res.task.reused ?? null,
    };
  }

  const writeWsId = getWriteWorkspaceId(targetWs, {
    isScopedToken: client.isWorkspaceScopedToken,
  });
  const task = await client.createTask({
    title: input.text,
    ...(input.description ? { description: input.description } : {}),
    ...(writeWsId ? { workspace_id: writeWsId } : {}),
    ...(input.dueDate ? { due: { date: input.dueDate } } : {}),
    ...(input.deadline ? { deadline: input.deadline } : {}),
    ...(input.start ? { start: input.start } : {}),
    ...(input.startTime ? { start_time: input.startTime } : {}),
    ...(input.priority && input.priority >= 1 && input.priority <= 4
      ? { priority: Math.round(input.priority) as TaskPriority }
      : {}),
    ...(input.energy ? { energy: input.energy } : {}),
    ...(input.sector ? { sector: input.sector } : {}),
    ...(input.estimateMinutes
      ? { estimate_minutes: input.estimateMinutes }
      : {}),
  });

  return {
    id: task.id,
    title: safeText(task.title),
    workspace: safeText(targetWs.name),
  };
}
