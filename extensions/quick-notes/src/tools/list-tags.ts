import { listTags } from "../services/assistant";

/**
 * Lists the tags of Quick Notes with the number of notes each one is on, and the number of notes
 * without any tag. Use it to pick tags that exist already when tagging a note.
 */
export default async function tool() {
  return listTags();
}
