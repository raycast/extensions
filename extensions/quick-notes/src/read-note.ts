import { readMentionedNote } from "./services/assistant";

type Input = {
  /** The address of a note, as the Notes search of the @ menu gave it. */
  uri: string;
};

/** Gives Raycast AI the text of a note that is mentioned in a message. */
export default async function readNote(input: Input): Promise<string> {
  return readMentionedNote(input.uri);
}
