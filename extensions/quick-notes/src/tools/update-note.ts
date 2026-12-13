import type { Tool } from "@raycast/api";
import { confirmUpdate, updateNote } from "../services/assistant";

type Input = {
  /** The id of the note, as search-notes returned it or as a mentioned note shows it ("Note id"). */
  id: string;
  /** A new title in plain text of at most 100 characters. Leave out to keep the title. */
  title?: string;
  /**
   * The complete new text of the note in Markdown. It replaces everything the note says, so it has
   * to include the parts that stay: read the note with get-note first. Leave out to keep the text.
   */
  body?: string;
  /** Tags to put on the note. Prefer tags that exist already (see list-tags). */
  addTags?: string[];
  /** Tags to take off the note. */
  removeTags?: string[];
};

export const confirmation: Tool.Confirmation<Input> = (input) => confirmUpdate(input);

/**
 * Changes a note: a new title, a new text, tags added or tags taken off. Only what is passed
 * changes. To add text to a note use append-to-note instead; replace the text only when the user
 * asks for the note to be rewritten or corrected.
 */
export default async function tool(input: Input) {
  return updateNote(input);
}
