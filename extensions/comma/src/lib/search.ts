// Search Tasks: loads paged Tasks or server search hits for the active Workspace.
import {
  Unauthorized,
  type ApiTask,
  type ApiTaskHit,
  type CommaApi,
} from "./api";
import { inWorkspace } from "./ask";
import type { CommaStore, Workspace } from "./store";

export type TaskRow =
  | { kind: "task"; workspace: Workspace; task: ApiTask }
  | { kind: "hit"; workspace: Workspace; hit: ApiTaskHit };

export interface TaskCursor {
  workspaceId: string;
  next: string;
}

export type TaskPageOutcome =
  | { kind: "signed_out" }
  | { kind: "choose_workspace" }
  | { kind: "workspace_changed"; workspace: Workspace }
  | { kind: "ready"; rows: TaskRow[]; hasMore: boolean; cursor?: TaskCursor };

export interface LoadTaskPageDeps {
  store: CommaStore;
  /** The API with `token`'s session. */
  api(token: string): CommaApi;
}

export async function loadTaskPage(
  deps: LoadTaskPageDeps,
  query: string,
  cursor?: TaskCursor,
): Promise<TaskPageOutcome> {
  const session = await deps.store.session();
  if (!session) return { kind: "signed_out" };
  const client = deps.api(session.token);
  try {
    if (query) {
      const read = await inWorkspace(deps.store, client, (workspace) =>
        client.search(workspace.groupId, query),
      );
      if (!read) return { kind: "choose_workspace" };
      return {
        kind: "ready",
        rows: read.value.map((hit) => ({
          kind: "hit",
          workspace: read.workspace,
          hit,
        })),
        hasMore: false,
      };
    }
    const read = await inWorkspace(deps.store, client, (workspace) =>
      client.tasks(
        workspace.groupId,
        cursor?.workspaceId === workspace.id ? cursor.next : undefined,
      ),
    );
    if (!read) return { kind: "choose_workspace" };
    // Never append a replacement workspace's first page onto the previous workspace's paginated list.
    if (cursor && read.workspace.id !== cursor.workspaceId) {
      return { kind: "workspace_changed", workspace: read.workspace };
    }
    return {
      kind: "ready",
      rows: read.value.tasks.map((task) => ({
        kind: "task",
        workspace: read.workspace,
        task,
      })),
      hasMore: read.value.next !== undefined,
      cursor: read.value.next
        ? { workspaceId: read.workspace.id, next: read.value.next }
        : undefined,
    };
  } catch (error) {
    if (error instanceof Unauthorized) {
      if (await deps.store.clearSessionIfTokenMatches(session.token)) {
        return { kind: "signed_out" };
      }
      const replacement = await deps.store.session();
      if (!replacement) return { kind: "signed_out" };
    }
    throw error;
  }
}
