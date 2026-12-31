import type { Tool } from "@raycast/api";
import { confirmDelete, deleteNote } from "../services/assistant";

type Input = {
  /** The id of the note, as search-notes returned it or as a mentioned note shows it ("Note id"). */
  id: string;
};

export const confirmation: Tool.Confirmation<Input> = (input) => confirmDelete(input.id);

/**
 * Deletes one note. Use it only when the user asked for exactly this note to be deleted. Its
 * Markdown file in the Auto Save folder, if there is one, is moved to the Trash.
 */
export default async function tool(input: Input) {
  return deleteNote(input.id);
}
