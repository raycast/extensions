import { dayDiff, isDueByToday, isOverdue, shownDate } from "../lib/dates";
import { compact, findList, freshSnapshot } from "../lib/tools";
import { workspace } from "../lib/remctl";
import type { Reminder, WorkspacePage } from "../lib/types";

/** The most reminders one answer carries; larger results say they were shortened. */
const LIMIT = 200;

type Input = {
  /**
   * Which reminders to read:
   * - "today": due today plus overdue (what Reminders shows in Today)
   * - "overdue": past due only
   * - "upcoming": due from today through `days` days ahead
   * - "flagged", "urgent": flagged or urgent reminders
   * - "all": every active reminder
   * - "completed": recently completed reminders
   */
  view: "today" | "overdue" | "upcoming" | "flagged" | "urgent" | "all" | "completed";
  /** For "upcoming": how many days ahead to include. Defaults to 7. */
  days?: number;
  /** Only reminders in this list (name). */
  list?: string;
};

/**
 * Read reminders by date or state. Each reminder has a numeric `id` to pass to other tools,
 * `due` as local "YYYY-MM-DD" (all-day) or "YYYY-MM-DD HH:MM", and a `link` that opens it in Reminders.
 */
export default async function tool(input: Input) {
  const snapshot = await freshSnapshot();
  const list = input.list ? findList(snapshot.lists, { list: input.list }) : undefined;
  if (input.list && !list) return { error: `No list named “${input.list}”. Call get-lists for names.` };
  let items: Reminder[];
  // How many match in all; the completed view reads one page, so it can be more than it returns.
  let matching: number | undefined;
  if (input.view === "completed") {
    const page = await workspace<WorkspacePage>({
      view: "completed",
      sort: "completed",
      limit: 100,
      listId: list?.id,
    });
    items = page.items;
    matching =
      page.nextOffset !== null && page.nextOffset !== undefined ? Math.max(page.total, items.length + 1) : page.total;
  } else {
    const now = new Date();
    const horizon = input.days ?? 7;
    const filters: Record<Exclude<Input["view"], "completed">, (item: Reminder) => boolean> = {
      today: (item) => isDueByToday(item, now),
      overdue: (item) => isOverdue(item, now),
      upcoming: (item) => {
        const date = shownDate(item);
        return !!date && dayDiff(date, now) >= 0 && dayDiff(date, now) <= horizon;
      },
      flagged: (item) => item.flagged,
      urgent: (item) => item.urgent,
      all: () => true,
    };
    items = snapshot.items
      .filter(
        (item) =>
          !item.completed &&
          filters[input.view as Exclude<Input["view"], "completed">](item) &&
          (!list || item.listId === list.id),
      )
      .sort((a, b) => (shownDate(a)?.getTime() ?? Infinity) - (shownDate(b)?.getTime() ?? Infinity));
  }
  const returned = items.slice(0, LIMIT);
  const count = Math.max(matching ?? items.length, items.length);
  return {
    view: input.view,
    today: new Date().toDateString(),
    count,
    returned: returned.length,
    ...(count > returned.length
      ? {
          truncated: true,
          note: `Only ${returned.length} of ${count} reminders${input.view === "completed" ? ", most recently completed first" : ", soonest first"}. Narrow the request (a list, or a shorter "upcoming" range) before acting on all of them.`,
        }
      : {}),
    reminders: returned.map(compact),
  };
}
