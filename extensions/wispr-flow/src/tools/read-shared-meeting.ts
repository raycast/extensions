import { callToolForAI } from "../mcp/client";

type Input = {
  /** The pasted Wispr Flow share link (https://notes.wisprflow.ai/shared/...) or its bare slug. */
  url: string;
  /**
   * Whether to ask for the transcript. Wispr Flow only returns it when the user owns the note,
   * or was invited by email and the owner's organisation shares transcripts. Otherwise only the summary comes back.
   */
  includeTranscript?: boolean;
  /** Character offset to start the transcript from when a previous result was cut short. */
  transcriptStartChar?: number;
};

export default async function tool(input: Input) {
  return callToolForAI("resolve_share_link", {
    url: input.url,
    view_transcript: input.includeTranscript
      ? input.transcriptStartChar
        ? { start_char: input.transcriptStartChar }
        : {}
      : undefined,
  });
}
