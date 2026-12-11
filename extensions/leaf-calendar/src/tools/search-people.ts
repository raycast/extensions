import { withLeaf } from "../lib/ai";

type Input = {
  /** A name or part of an email address, like "sam" or "rivera@". */
  query: string;
};

/** People you meet with and your Google contacts whose name or email matches, to find a guest's email address. */
export default async function tool(input: Input) {
  return withLeaf((client) => client.call("people.search", { query: input.query.trim() }));
}
