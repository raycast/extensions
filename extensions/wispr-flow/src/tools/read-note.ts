import { callToolForAI } from "../mcp/client";

type Input = {
  /** The note id from the Find Scratchpad Notes tool. */
  noteId: string;
  /** Character offset to start from, to read a long note in ranges. Leave it out for the first range. */
  startChar?: number;
};

export default async function tool(input: Input) {
  return callToolForAI("get_scratchpad_note", {
    note_id: input.noteId,
    view_content: input.startChar ? { start_char: input.startChar } : undefined,
  });
}
