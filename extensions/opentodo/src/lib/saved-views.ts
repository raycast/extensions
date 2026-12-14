import type { OpenTodoClient } from "../api/client";
import { formatErrorMessage, isOpenTodoApiError } from "../api/errors";
import type { Task } from "../api/types";

export interface SavedViewResult {
  tasks: Task[];
  warnings: string[];
  error?: string;
}

// A restricted or deleted view must not prevent the other menu sections loading.
export async function loadSavedViews(
  client: OpenTodoClient,
  ids: string[],
): Promise<Record<string, SavedViewResult>> {
  const entries = await Promise.all(
    [...new Set(ids)].map(async (id): Promise<[string, SavedViewResult]> => {
      try {
        return [id, await client.listViewTasks(id)];
      } catch (error) {
        const message =
          isOpenTodoApiError(error) && error.isNotFound()
            ? "This saved view is missing or the server needs an update."
            : formatErrorMessage(error);
        return [id, { tasks: [], warnings: [], error: message }];
      }
    }),
  );
  return Object.fromEntries(entries);
}
