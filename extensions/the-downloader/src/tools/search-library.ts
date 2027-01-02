import { settleOnStart } from "../lib/jobs/env.js";
import { searchLibrary } from "../lib/library.js";
import { libraryForAI } from "../lib/library-ask.js";
import { libraryDir } from "../lib/library-run.js";

type Input = {
  /**
   * The two or three words that matter, in the language spoken in the videos (Czech words for Czech videos), without
   * the rest of the question. Quotation marks look for an exact phrase.
   */
  query: string;
};

const MOST = 8;

/** Finds passages in what the user has downloaded: speech with timestamps, saved pages and notes. */
export default async function tool(input: Input) {
  // Downloads that finished while no command was open: recorded and counted now, without holding up this tool.
  void settleOnStart();
  const query = typeof input.query === "string" ? input.query.trim().slice(0, 300) : "";
  if (!query) throw new Error("Say what to look for.");
  const root = libraryDir();
  const { hits, searched } = await searchLibrary(root, query, { limit: MOST });
  return libraryForAI(root, query, hits, searched);
}
