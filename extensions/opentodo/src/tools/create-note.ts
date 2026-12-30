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
    ? `Create today’s OpenTodo Daily Note or append to it?`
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
  const { note, outcome } = await captureNote(
    client,
    { me, workspaces, projects },
    targetWs,
    {
      title: input.title,
      body: input.body,
      day,
    },
  );
  if (outcome === "exists") {
    throw new Error(
      "Today's Daily Note already exists. Provide a body to append.",
    );
  }
  return {
    id: note.id,
    title: safeText(note.title),
    workspace: safeText(targetWs.name),
    ...(day ? { day, appended: outcome === "appended" } : {}),
  };
}
