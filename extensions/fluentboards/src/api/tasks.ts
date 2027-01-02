import { fbRequest } from "./client";
import { Task, TaskPriority } from "./types";

export async function listBoardTasks(boardId: number): Promise<Task[]> {
  const res = await fbRequest<{ tasks: Task[] }>(`/projects/${boardId}/tasks`);
  return res.tasks ?? [];
}

export async function getTask(boardId: number, taskId: number): Promise<Task> {
  const res = await fbRequest<{ task: Task }>(
    `/projects/${boardId}/tasks/${taskId}`,
  );
  return res.task;
}

export interface CreateTaskPayload {
  title: string;
  stage_id: number;
  priority?: TaskPriority;
  description?: string;
  due_at?: string | null;
  started_at?: string | null;
  assignees?: number[];
  labels?: number[];
}

export async function createTask(
  boardId: number,
  payload: CreateTaskPayload,
): Promise<{ message: string; task: Task }> {
  return fbRequest<{ message: string; task: Task }>(
    `/projects/${boardId}/tasks`,
    {
      method: "POST",
      body: JSON.stringify({
        task: {
          board_id: boardId,
          status: "open",
          ...payload,
          assignees: payload.assignees ?? [],
          labels: payload.labels ?? [],
        },
      }),
    },
  );
}

export async function updateTaskProperty(
  boardId: number,
  taskId: number,
  payload: Partial<Pick<Task, "title" | "description" | "priority" | "status">>,
): Promise<{ message: string; task?: Task }> {
  // The API updates one property per request: { property, value }.
  let last: { message: string; task?: Task } = { message: "" };
  for (const [property, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    last = await setTaskProperty(boardId, taskId, property, value);
  }
  return last;
}

export async function setTaskProperty(
  boardId: number,
  taskId: number,
  property: string,
  value: unknown,
): Promise<{ message: string; task?: Task }> {
  return fbRequest<{ message: string; task?: Task }>(
    `/projects/${boardId}/tasks/${taskId}`,
    {
      method: "PUT",
      body: JSON.stringify({ property, value }),
    },
  );
}

/** Toggles each user id: adds if not assigned, removes if assigned. */
export async function toggleTaskAssignee(
  boardId: number,
  taskId: number,
  userId: number,
) {
  return setTaskProperty(boardId, taskId, "assignees", [userId]);
}

export async function archiveTask(boardId: number, taskId: number) {
  return setTaskProperty(boardId, taskId, "archived_at", "yes");
}

export async function moveTask(
  boardId: number,
  taskId: number,
  newStageId: number,
  newIndex = 1,
): Promise<{ message: string; task?: Task }> {
  return fbRequest<{ message: string; task?: Task }>(
    `/projects/${boardId}/tasks/${taskId}/move-task`,
    {
      method: "PUT",
      body: JSON.stringify({
        newStageId,
        newIndex,
      }),
    },
  );
}

export async function moveTaskToNextStage(
  boardId: number,
  taskId: number,
): Promise<{ message: string; task?: Task }> {
  return fbRequest<{ message: string; task?: Task }>(
    `/projects/${boardId}/tasks/${taskId}/move-to-next-stage`,
    { method: "PUT" },
  );
}

export async function togglePinTask(
  boardId: number,
  taskId: number,
): Promise<{ message: string }> {
  return fbRequest<{ message: string }>(
    `/projects/${boardId}/tasks/${taskId}/pin`,
    { method: "PUT" },
  );
}

export async function cloneTask(
  boardId: number,
  taskId: number,
): Promise<{ message: string; task?: Task }> {
  return fbRequest<{ message: string; task?: Task }>(
    `/projects/${boardId}/tasks/${taskId}/clone-task`,
    { method: "POST" },
  );
}

export async function updateTaskDates(
  boardId: number,
  taskId: number,
  dates: {
    started_at?: string | null;
    due_at?: string | null;
    remind_at?: string | null;
    reminder_type?: string | null;
  },
): Promise<{ message: string }> {
  return fbRequest<{ message: string }>(
    `/projects/${boardId}/tasks/${taskId}/dates`,
    {
      method: "POST",
      body: JSON.stringify(dates),
    },
  );
}

export async function toggleAssignYourself(
  boardId: number,
  taskId: number,
  assign: boolean,
): Promise<{ message: string }> {
  const action = assign ? "assign-yourself" : "detach-yourself";
  return fbRequest<{ message: string }>(
    `/projects/${boardId}/tasks/${taskId}/${action}`,
    { method: "POST" },
  );
}

export async function deleteTask(
  boardId: number,
  taskId: number,
): Promise<{ message: string }> {
  return fbRequest<{ message: string }>(
    `/projects/${boardId}/tasks/${taskId}`,
    { method: "DELETE" },
  );
}
