import { getNote } from "../services/assistant";

type Input = {
  /** The id of the note, as search-notes returned it or as a mentioned note shows it ("Note id"). */
  id: string;
};

/**
 * Reads one note in full: its text in Markdown, its title, tags and dates. Use it before answering
 * a question about what a note says, and before replacing a note's text.
 */
export default async function tool(input: Input) {
  return getNote(input.id);
}
