import { compact, findList, freshSnapshot } from "../lib/tools";
import { workspace } from "../lib/remctl";
import type { WorkspacePage } from "../lib/types";

type Input = {
  /** Words to find in titles, notes, saved links, and tags. Case and accents are ignored. */
  query: string;
  /** Also search completed reminders. */
  includeCompleted?: boolean;
  /** Only search this list (name). */
  list?: string;
};

/** Search reminders by text. Returns up to 50 matches, newest data from RemCTL. */
export default async function tool(input: Input) {
  const snapshot = await freshSnapshot();
  const list = input.list ? findList(snapshot.lists, { list: input.list }) : undefined;
  if (input.list && !list) return { error: `No list named “${input.list}”. Call get-lists for names.` };
  const page = await workspace<WorkspacePage>({
    view: "all",
    query: input.query.replace(/^#/, ""),
    includeCompleted: !!input.includeCompleted,
    listId: list?.id,
    limit: 50,
  });
  return { query: input.query, total: page.total, reminders: page.items.map(compact) };
}
