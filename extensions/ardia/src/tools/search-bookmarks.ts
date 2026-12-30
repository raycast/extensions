import { call } from "../lib";

/** Search Ardia bookmarks. */
export default async function tool(input: {
  /** Search text; empty lists all */
  query?: string;
  /** Max results (default 25) */
  limit?: number;
}) {
  return call("bookmarks.search", { query: input.query ?? "", limit: input.limit ?? 25 });
}
