import { callToolForAI } from "../mcp/client";

type Input = {
  /** The meeting id from the Find Meetings tool. */
  meetingId: string;
  /**
   * Whether to include the verbatim transcript. The default is true.
   * The transcript is the source of truth; the summary can drop details.
   */
  includeTranscript?: boolean;
  /**
   * Character offset to start the transcript from. Use 0 or leave it out for the first range.
   * When the result says it was cut short, call again with the continuation offset named in the marker.
   */
  transcriptStartChar?: number;
  /** Character offset to start the markdown notes from, to read a long set of notes in ranges. */
  notesStartChar?: number;
};

export default async function tool(input: Input) {
  const includeTranscript = input.includeTranscript ?? true;
  return callToolForAI("get_meeting", {
    meeting_id: input.meetingId,
    view_transcript: includeTranscript
      ? input.transcriptStartChar
        ? { start_char: input.transcriptStartChar }
        : {}
      : undefined,
    view_content: input.notesStartChar
      ? { start_char: input.notesStartChar }
      : undefined,
  });
}
