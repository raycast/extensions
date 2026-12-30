import { Tool } from "@raycast/api";
import { Note, request } from "../api";

type Input = {
  /** A short title. Optional. */
  title?: string;
  /** The note's text, in Markdown. */
  text: string;
  /** A project or area id from get-projects. Optional. */
  projectId?: string;
  /** Optional tag names. */
  tags?: string[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Add this note to init.Tasks?",
  info: [
    { name: "Title", value: input.title },
    { name: "Text", value: input.text.length > 200 ? `${input.text.slice(0, 200)}…` : input.text },
    { name: "Tags", value: input.tags?.join(", ") },
  ],
});

/** Adds a note to the user's init.Tasks. */
export default async function tool(input: Input) {
  const note = await request<Note>("POST", "/notes", {
    body: {
      ...(input.title ? { title: input.title } : {}),
      body: input.text,
      ...(input.projectId ? { parentId: input.projectId } : {}),
      ...(input.tags?.length ? { tags: input.tags } : {}),
    },
  });
  return { id: note.id, title: note.title };
}
