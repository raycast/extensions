import { readApi } from "../connections";
import { brief } from "../lib/brief";

type Input = {
  /** Words to find in titles and texts. "exact words" in quotes, -word to leave out, title:word for titles only. Leave empty to list. */
  query?: string;
  /** Which articles: unread, all, later, toread, recent, read, episodes. Default: all with a query, unread without. */
  show?: "unread" | "all" | "later" | "toread" | "recent" | "read" | "episodes";
  /** How many, 1 to 50. Default 20. */
  limit?: number;
};

export default async function tool(input: Input) {
  const show = input.show ?? (input.query ? "all" : "unread");
  const limit = Math.min(Math.max(Math.round(input.limit ?? 20), 1), 50);
  const page = await readApi().articles(`show:${show}`, input.query, undefined, limit);
  return { articles: page.items.map(brief), more: Boolean(page.next) };
}
