import { searchMentions } from "../services/assistant";

type Input = {
  /** What was typed in the @ menu of AI Chat after choosing Quick Notes. Empty lists the latest notes. */
  query: string;
};

type Item = {
  title: string;
  description?: string;
  /** Read by src/read-note.ts when the message is sent. */
  uri?: string;
  /** The note itself, for notes short enough to travel with the mention. */
  content?: string;
};

/** Lists the notes that can be mentioned in a message to Raycast AI. */
export default async function tool(input: Input): Promise<Item[]> {
  return searchMentions(input?.query ?? "");
}
