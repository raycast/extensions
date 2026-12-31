import { loadToday, loadUpcoming, loadInbox, Section } from "../data";

type Input = {
  /** Which list to read: "today" (overdue, from earlier days and today), "upcoming" (dated after today) or "inbox". */
  list: "today" | "upcoming" | "inbox";
};

/** Reads one of the user's init.Tasks lists. */
export default async function tool(input: Input) {
  if (input.list === "inbox") {
    const inbox = await loadInbox();
    return {
      captures: inbox.captures.map((item) => ({
        id: item.id,
        text: item.title || item.text || item.url,
        url: item.url,
      })),
      tasks: inbox.todos.map((row) => describe(row.todo, row.occurrenceDate)),
    };
  }
  const sections: Section[] = input.list === "upcoming" ? await loadUpcoming() : await loadToday();
  return sections.map((section) => ({
    section: section.title,
    tasks: section.rows.map((row) => describe(row.todo, row.occurrenceDate)),
  }));
}

function describe(todo: import("../api").Todo, occurrenceDate?: string) {
  return {
    id: todo.id,
    title: todo.title,
    date: occurrenceDate ?? todo.whenDate,
    time: todo.whenTime,
    deadline: todo.deadline,
    tags: todo.tags,
    priority: todo.priority,
    repeats: Boolean(todo.recurrenceRule),
    projectId: todo.parentId,
    notes: todo.description,
  };
}
