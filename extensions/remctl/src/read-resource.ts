import { compact } from "./lib/tools";
import { remctl, workspace } from "./lib/remctl";
import { describeRecurrence, fullDue } from "./lib/dates";
import { cachedSnapshot, fetchSnapshot } from "./lib/store";
import type { Reminder, WorkspacePage } from "./lib/types";

type Input = {
  /** A `remctl://reminder/<id>` or `remctl://list/<id>` URI from a mention search. */
  uri: string;
};

function reminderMarkdown(item: Reminder) {
  const lines = [`# ${item.title}`, ""];
  const facts = [
    ["RemCTL id", String(item.id)],
    ["List", [item.list, item.section].filter(Boolean).join(" › ")],
    ["Due", fullDue(item)],
    ["Repeats", describeRecurrence(item.recurrence)],
    ["Priority", item.priority !== "none" ? item.priority : undefined],
    ["Flagged", item.flagged ? "yes" : undefined],
    ["Urgent", item.urgent ? "yes" : undefined],
    ["Tags", item.tags?.map((tag) => `#${tag}`).join(" ")],
    ["Links", item.links?.map((link) => link.url).join(", ") ?? item.url],
    ["Completed", item.completed ? "yes" : undefined],
  ].filter(([, value]) => value);
  lines.push(...facts.map(([name, value]) => `- **${name}:** ${value}`));
  if (item.notes) lines.push("", "## Notes", "", item.notes);
  if (item.subtasks?.length) {
    lines.push(
      "",
      "## Subtasks",
      "",
      ...item.subtasks.map((sub) => `- [${sub.completed ? "x" : " "}] ${sub.title} (id ${sub.id})`),
    );
  }
  lines.push("", `[Open in Reminders](${item.deepLink})`);
  return lines.join("\n");
}

/** Reads the items the `@` mention searches offer, as Markdown the AI can use. */
export default async function readResource(input: Input) {
  const match = input.uri.match(/^remctl:\/\/(reminder|list)\/(.+)$/);
  if (!match) return `Unknown RemCTL resource: ${input.uri}`;
  const [, kind, id] = match;
  if (kind === "reminder") {
    const item = await remctl<Reminder>(["info", id]);
    return reminderMarkdown(item);
  }
  const snapshot = cachedSnapshot() ?? (await fetchSnapshot());
  const list = snapshot.lists.find((item) => String(item.id) === id);
  const page = await workspace<WorkspacePage>({ view: "all", listId: Number(id), sort: "manual", limit: 500 });
  const lines = [`# ${list?.title ?? "List"} (list id ${id})`, ""];
  let section: string | undefined;
  for (const item of page.items) {
    if ((item.section ?? "") !== (section ?? "") && item.section) lines.push("", `## ${item.section}`);
    section = item.section;
    const c = compact(item);
    lines.push(
      `${item.isSubtask ? "  " : ""}- [ ] ${item.title} (id ${item.id}${c.due ? `, due ${c.due}` : ""}${item.flagged ? ", flagged" : ""})`,
    );
  }
  if (!page.items.length) lines.push("No active reminders.");
  return lines.join("\n");
}
