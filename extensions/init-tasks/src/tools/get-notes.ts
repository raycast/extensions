import { Note, profile, request } from "../api";

type Input = {
  /** Words to look for in note titles, text and tags. Leave empty for the most recently edited notes. */
  query?: string;
};

/** Reads the user's notes in init.Tasks, with their full text, most recently edited first. */
export default async function tool(input: Input) {
  const page = await request<{ data: Note[] }>("GET", "/notes", {
    query: { order: "edited", limit: "20", q: input.query?.trim() || undefined, profile: profile() },
  });
  return page.data.map((note) => ({
    id: note.id,
    title: note.title,
    text: note.body,
    projectId: note.parentId,
    tags: note.tags,
    pinned: note.pinned,
    edited: note.editedAt ?? note.updatedAt,
  }));
}
