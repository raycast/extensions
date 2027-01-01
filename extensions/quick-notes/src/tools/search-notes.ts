import { searchNotes } from "../services/assistant";

type Input = {
  /**
   * Words to look for in the titles, text and tags of the notes. A note has to contain every word,
   * so one or two distinctive words find more than a whole sentence. Leave out to list the most
   * recently changed notes.
   */
  query?: string;
  /** Only notes that have this tag, for example "work". The tags that exist are listed by list-tags. */
  tag?: string;
};

/**
 * Finds notes and returns each one's id, title, tags, dates and an excerpt of its text. Use it
 * first whenever a note is to be read, changed or deleted, to get the note's id. At most 20 notes
 * are listed, the best matches first, together with the total number of matches.
 */
export default async function tool(input: Input) {
  // Called without arguments, a tool is given nothing at all
  return searchNotes(input ?? {});
}
