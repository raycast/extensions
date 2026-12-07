import { Icon } from "@raycast/api";
import { workspace } from "../lib/remctl";
import { dueLabel } from "../lib/dates";
import type { WorkspacePage } from "../lib/types";

type Input = {
  /** What the user typed after choosing the search; empty for today's reminders. */
  query: string;
};

/** Reminders for the AI Chat `@` menu. Each is read in full by the resource provider when sent. */
export default async function tool(input: Input) {
  const query = input.query.trim();
  const page = await workspace<WorkspacePage>(query ? { view: "all", query, limit: 30 } : { view: "today", limit: 30 });
  return page.items.map((item) => ({
    title: item.title,
    uri: `remctl://reminder/${item.id}`,
    description: [item.list, dueLabel(item)].filter(Boolean).join(" · "),
    icon: item.flagged ? Icon.Flag : Icon.Circle,
  }));
}
