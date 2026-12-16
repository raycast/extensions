import { mergePages, type Page } from "../lib/model";
import { readNirvana } from "../lib/nirvana";

type Input = {
  /** Narrow Nirvana query. Examples: in:focus area:"Work", is:task is:open name:"Invoice", is:overdue, due:today, is:completed completed:this-week, is:project is:active. */
  query: string;
  /** Only use nextCursor from the previous response with exactly the same query. */
  cursor?: string;
};

export default async function searchTasks(input: Input) {
  const query = input.query.trim();
  if (!query) throw new Error("Provide a Nirvana query.");
  const data = await readNirvana<Page>("get_tasks", {
    query,
    limit: 30,
    ...(input.cursor ? { cursor: input.cursor } : {}),
  });
  if (!data.ok || !Array.isArray(data.groups)) throw new Error("Could not read Nirvana search results.");
  const items = mergePages([data])
    .filter((t) => !t.cancelled && t.list !== "trash" && t.status !== "trash")
    .map((t) => ({
      id: t.id,
      title: t.name,
      type: t.type,
      areas: t.areas,
      list: t.list ?? undefined,
      project: t.project?.name ?? undefined,
      done: t.done,
      focus: t.in_focus,
      start: t.start ?? undefined,
      deadline: t.due ?? undefined,
      reminder: t.reminder ?? undefined,
      waitingFor: t.waiting_for ?? undefined,
    }));
  return {
    today: data.today,
    items,
    nextCursor: data.has_more ? (data.next_cursor ?? undefined) : undefined,
  };
}
