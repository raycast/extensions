import { ServerUpdateRequiredError } from "./errors";
import type { TaskState } from "./types";

export interface ApiDescription {
  paths?: Record<
    string,
    {
      get?: { parameters?: { name: string }[] };
      post?: object;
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
  if (
    !paths?.["/api/v1/tasks/query"]?.post ||
    !paths["/api/v1/views/{id}/tasks"]?.get ||
    !Array.isArray(params) ||
    !params.some((p) => p?.name === "include_state") ||
    !params.some((p) => p?.name === "workspace_id")
  ) {
    throw new ServerUpdateRequiredError();
  }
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
