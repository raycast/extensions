import type { Tool } from "@raycast/api";
import { appendToNote, confirmAppend } from "../services/assistant";

type Input = {
  /** The id of the note, as search-notes returned it or as a mentioned note shows it ("Note id"). */
  id: string;
  /** The Markdown text to add at the end of the note. Only the new text, not what the note says already. */
  text: string;
};

export const confirmation: Tool.Confirmation<Input> = (input) => confirmAppend(input);

/**
 * Adds text to the end of a note and keeps everything that is in it. Use it whenever something is
 * to be added to a note, rather than replacing the note's text with update-note.
 */
export default async function tool(input: Input) {
  return appendToNote(input);
}
