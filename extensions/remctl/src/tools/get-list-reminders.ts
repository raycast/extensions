import { compact, findList, freshSnapshot } from "../lib/tools";
import { workspace } from "../lib/remctl";
import type { WorkspacePage } from "../lib/types";

type Input = {
  /** List name. Use this or listId. */
  list?: string;
  /** Numeric list id from get-lists. */
  listId?: number;
  /** A custom smart list's name, instead of a list. */
  smartList?: string;
  /** Include completed reminders. */
  includeCompleted?: boolean;
};

/** Read one list (or custom smart list) in Reminders' own order, with each reminder's section and subtasks. */
export default async function tool(input: Input) {
  const snapshot = await freshSnapshot();
  if (input.smartList) {
    const smart = snapshot.smartLists.find(
      (item) => item.name.toLowerCase() === input.smartList!.toLowerCase() && item.kind === "custom",
    );
    if (!smart) return { error: `No custom smart list named “${input.smartList}”.` };
    const page = await workspace<WorkspacePage>({ view: "smart", smartId: smart.id, limit: 500 });
    return { smartList: smart.name, count: page.total, reminders: page.items.map(compact) };
  }
  const list = findList(snapshot.lists, input);
  if (!list) return { error: `No list matches. Call get-lists for names and ids.` };
  const page = await workspace<WorkspacePage>({
    view: "all",
    listId: list.id,
    includeCompleted: !!input.includeCompleted,
    sort: "manual",
    limit: 500,
  });
  return {
    list: list.title,
    listId: list.id,
    sections: snapshot.sections.filter((section) => section.listId === list.id).map((section) => section.title),
    count: page.total,
    reminders: page.items.map(compact),
  };
}
