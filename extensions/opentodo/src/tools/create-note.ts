import { Tool } from "@raycast/api";
import { getOpenTodoClient } from "../api/instance";
import { getLocalToday } from "../lib/dates";
import { safeText } from "../lib/e2ee";
import { captureNote } from "../lib/notes";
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
    ? input.body?.trim()
      ? "Append to today’s daily note in the selected workspace? OpenTodo may first create or restore the note in its configured project, even in another workspace."
      : "Create or restore today’s daily note in OpenTodo’s configured project? An existing note will stay unchanged."
    : `Create OpenTodo note "${safeText(input.title)}"?`,
});

export default async function createNoteTool(input: Input) {
  const client = getOpenTodoClient();
  const [me, workspaces, projects] = await Promise.all([
    client.getMe(),
    client.listWorkspaces(),
    client.listProjects(),
  ]);
  const targetWs = await resolveToolWorkspace(workspaces, input.workspace);
  const day = input.isDaily ? getLocalToday() : undefined;
  const result = await captureNote(
    client,
    { me, workspaces, projects },
    targetWs,
    {
      title: input.title,
      body: input.body,
      day,
    },
  );
  if (!result || result.outcome === "exists") {
    throw new Error(
      "Today's Daily Note already exists. Provide a body to append.",
    );
  }
  const { note, outcome } = result;
  return {
    id: note.id,
    title: safeText(note.title),
    workspace: safeText(targetWs.name),
    ...(day ? { day, appended: outcome === "appended" } : {}),
  };
}
