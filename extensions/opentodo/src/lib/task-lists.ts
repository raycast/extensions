import type { OpenTodoClient } from "../api/client";
import { formatErrorMessage, isOpenTodoApiError } from "../api/errors";
import type { Section, Task } from "../api/types";

export interface TaskListResult {
  tasks: Task[];
  warnings: string[];
  error?: string;
}

// A saved view ID or an unsaved filter in the current workspace.
export type TaskListRequest =
  string | { query: string; workspaceId: string; liveSearchScope?: string };

export function taskListKey(request: TaskListRequest) {
  if (typeof request === "string") return request;
  // The promise cache still varies by query. Live search keeps one display
  // key per connection and workspace while the next response is pending.
  return request.liveSearchScope
    ? JSON.stringify(["search", request.liveSearchScope, request.workspaceId])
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
              ? "This saved view was deleted or is unavailable to this token."
              : formatErrorMessage(error);
          return [id, { tasks: [], warnings: [], error: message }];
        }
      },
    ),
  );
  return Object.fromEntries(entries);
}

// Archiving a section removes its rows from project lists only. The same
// tasks still belong in Today, search and server-evaluated saved views.
export function projectListTasks(tasks: Task[], sections: Section[]): Task[] {
  const archived = new Set(
    sections.filter((s) => s.archived_at != null).map((s) => s.id),
  );
  return archived.size
    ? tasks.filter((task) => !task.section_id || !archived.has(task.section_id))
    : tasks;
}
