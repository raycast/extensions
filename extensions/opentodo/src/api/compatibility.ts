import { ServerUpdateRequiredError } from "./errors";
import type { Note, TaskState, TimeEntry } from "./types";

export interface ApiDescription {
  paths?: Record<
    string,
    {
      get?: { parameters?: { name: string }[] };
      post?: { parameters?: { name: string }[] };
      put?: { parameters?: { name: string }[] };
      patch?: object;
    }
  >;
}

// A self-hosted build can include a merged API before it has a release number.
// Add new required operations and parameters here, alongside their response checks.
export function requireCurrentApi(api: ApiDescription): void {
  if (!api || typeof api !== "object" || Array.isArray(api)) {
    throw new Error(
      "Check your OpenTodo server URL. The server did not return an API description.",
    );
  }
  const paths = api.paths;
  const params = paths?.["/api/v1/tasks"]?.get?.parameters;
  const appendParams = paths?.["/api/v1/notes/{id}/append"]?.post?.parameters;
  const dailyParams = paths?.["/api/v1/daily-notes/{day}"]?.put?.parameters;
  if (
    !paths?.["/api/v1/tasks/query"]?.post ||
    !paths["/api/v1/views/{id}/tasks"]?.get ||
    !paths["/api/v1/me"]?.get ||
    !paths["/api/v1/notes"]?.get ||
    !paths["/api/v1/notes"]?.post ||
    !Array.isArray(appendParams) ||
    !appendParams.some((p) => p?.name === "id") ||
    !Array.isArray(dailyParams) ||
    !dailyParams.some((p) => p?.name === "day") ||
    !paths["/api/v1/tasks/{id}"]?.get ||
    !paths["/api/v1/time-entries"]?.get ||
    !paths["/api/v1/time-entries"]?.post ||
    !paths["/api/v1/time-entries/running"]?.get ||
    !paths["/api/v1/time-entries/{id}"]?.patch ||
    !Array.isArray(params) ||
    !params.some((p) => p?.name === "include_state") ||
    !params.some((p) => p?.name === "workspace_id")
  ) {
    throw new ServerUpdateRequiredError();
  }
}

export function requireNote(note: Note): Note {
  if (
    typeof note?.id !== "string" ||
    !note.id ||
    (note.title != null && typeof note.title !== "string") ||
    (note.description != null && typeof note.description !== "string") ||
    (note.workspace_id != null && typeof note.workspace_id !== "string") ||
    (note.project_id != null && typeof note.project_id !== "string") ||
    (note.day != null && typeof note.day !== "string")
  )
    throw new ServerUpdateRequiredError();
  return note;
}

export function requireTimeEntry(entry: TimeEntry): TimeEntry {
  if (
    typeof entry?.id !== "string" ||
    !entry.id ||
    typeof entry.taskId !== "string" ||
    !entry.taskId ||
    !Number.isFinite(entry.startedAt) ||
    (entry.endedAt !== null && !Number.isFinite(entry.endedAt))
  )
    throw new ServerUpdateRequiredError();
  return entry;
}

export function requireBodyVersion(version: string | null | undefined) {
  if (typeof version !== "string" || !version.trim()) {
    throw new ServerUpdateRequiredError();
  }
  return version;
}

export function requireTaskState(
  state: TaskState | undefined,
  workspaceId?: string,
): TaskState {
  if (
    !state ||
    typeof state.workspace_id !== "string" ||
    !state.workspace_id ||
    (workspaceId && state.workspace_id !== workspaceId) ||
    typeof state.available !== "boolean" ||
    typeof state.blocked !== "boolean" ||
    typeof state.waiting_in_sequence !== "boolean" ||
    !Number.isInteger(state.blocks) ||
    state.blocks < 0
  ) {
    throw new ServerUpdateRequiredError();
  }
  return state;
}
