import { Tool } from "@raycast/api";
import { getOpenTodoClient } from "../api/instance";
import { getLocalToday } from "../lib/dates";
import { safeText } from "../lib/e2ee";
import { WorkspacePartitioner, getWriteWorkspaceId } from "../lib/workspaces";
import { resolveToolWorkspace } from "./get-workspaces";

type Input = {
  /** Note title (or set isDaily=true to append/create today's Daily Note) */
  title: string;
  /** Markdown content */
  body?: string;
  /** Set true to append to (or create) today's Daily Note */
  isDaily?: boolean;
  /** Optional workspace name or ID. Defaults to active workspace. */
  workspace?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: input.isDaily
    ? `Append to today's OpenTodo Daily Note?`
    : `Create OpenTodo note "${safeText(input.title)}"?`,
});

export default async function createNoteTool(input: Input) {
  const client = getOpenTodoClient();
  const [workspaces, projects] = await Promise.all([
    client.listWorkspaces(),
    client.listProjects(),
  ]);
  const targetWs = await resolveToolWorkspace(workspaces, input.workspace);
  const writeWsId = getWriteWorkspaceId(targetWs, {
    isScopedToken: client.isWorkspaceScopedToken,
  });

  if (input.isDaily) {
    const today = getLocalToday();
    const notes = await client.listNotes();
    const partitioner = new WorkspacePartitioner(workspaces, projects, []);
    const existing = partitioner
      .filterNotes(notes, targetWs.id)
      .find((n) => !n.deleted_at && n.day === today);
    if (existing) {
      if (input.body) await client.appendNote(existing.id, input.body);
      return {
        id: existing.id,
        title: safeText(existing.title),
        day: today,
        appended: true,
      };
    }
    const created = await client.createNote({
      title: `Daily Note · ${today}`,
      day: today,
      ...(input.body ? { description: input.body } : {}),
      ...(writeWsId ? { workspace_id: writeWsId } : {}),
    });
    return {
      id: created.id,
      title: safeText(created.title),
      day: today,
      appended: false,
    };
  }

  const created = await client.createNote({
    title: input.title,
    ...(input.body ? { description: input.body } : {}),
    ...(writeWsId ? { workspace_id: writeWsId } : {}),
  });
  return {
    id: created.id,
    title: safeText(created.title),
    workspace: safeText(targetWs.name),
  };
}
