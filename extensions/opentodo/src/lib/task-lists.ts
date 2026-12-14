import type { OpenTodoClient } from "../api/client";
import { formatErrorMessage, isOpenTodoApiError } from "../api/errors";
import type { Task } from "../api/types";

export interface TaskListResult {
  tasks: Task[];
  warnings: string[];
  error?: string;
}

// A saved view ID or an unsaved filter in the current workspace.
export type TaskListRequest = string | { query: string; workspaceId: string };

export function taskListKey(request: TaskListRequest) {
  return typeof request === "string"
    ? request
    : JSON.stringify([request.workspaceId, request.query]);
}

// An invalid filter or inaccessible view must not block other sections.
export async function loadTaskLists(
  client: OpenTodoClient,
  requests: TaskListRequest[],
): Promise<Record<string, TaskListResult>> {
  const unique = new Map(requests.map((r) => [taskListKey(r), r]));
  const entries = await Promise.all(
    [...unique].map(
      async ([id, request]): Promise<[string, TaskListResult]> => {
        try {
          const result =
            typeof request === "string"
              ? await client.listViewTasks(request)
              : await client.queryTasks(request.query, request.workspaceId);
          return [id, result];
        } catch (error) {
          const message =
            typeof request === "string" &&
            isOpenTodoApiError(error) &&
            error.isNotFound()
              ? "This saved view is missing or the server needs an update."
              : formatErrorMessage(error);
          return [id, { tasks: [], warnings: [], error: message }];
        }
      },
    ),
  );
  return Object.fromEntries(entries);
}
