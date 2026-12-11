import { createNote } from "../services/assistant";

type Input = {
  /**
   * A short title in plain text, without Markdown, of at most 100 characters. If another note has
   * this title, the new note gets a number behind its title.
   */
  title: string;
  /**
   * The text of the note in Markdown. Leave the title out of it: Quick Notes shows the title above
   * the text.
   */
  body?: string;
  /**
   * Tags for the note, for example ["work", "ideas"]. Prefer tags that exist already (see
   * list-tags); a tag that does not exist yet is created.
   */
  tags?: string[];
};

/**
 * Creates a new note and returns its id and the title it was given. Use it only for a new note:
 * to add something to a note that exists, use append-to-note.
 */
export default async function tool(input: Input) {
  return createNote(input);
}
